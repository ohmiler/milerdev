import { beforeEach, describe, expect, it, vi } from 'vitest';

const { dbTransaction, insertedRows, updatedSets, paymentState, isDuplicateKeyError, updateError } = vi.hoisted(() => ({
  dbTransaction: vi.fn(),
  insertedRows: [] as Array<Record<string, unknown>>,
  updatedSets: [] as Array<Record<string, unknown>>,
  paymentState: { status: 'verifying' as 'verifying' | 'completed' },
  isDuplicateKeyError: vi.fn().mockReturnValue(false),
  updateError: { current: null as Error | null },
}));

vi.mock('@/lib/db/safe-insert', () => ({
  isDuplicateKeyError,
}));
vi.mock('@/lib/db', () => ({ db: { transaction: dbTransaction } }));

import { fulfillManualPayment } from '@/lib/commerce/payment-fulfillment';

const payment = () => ({
  id: 'payment-1',
  userId: 'student-1',
  courseId: 'course-1',
  bundleId: null,
  amount: '990.00',
  currency: 'THB',
  method: 'promptpay',
  stripePaymentId: null,
  slipUrl: null,
  promptpayTransRef: null,
  itemTitle: 'Course One',
  status: paymentState.status,
  retryCount: 0,
  lastRetryAt: null,
  createdAt: new Date('2026-08-31T09:00:00.000Z'),
});

function transactionAdapter() {
  return {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([payment()]) })),
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn((data: Record<string, unknown>) => {
        updatedSets.push(data);
        return {
          where: vi.fn(() => (
            updateError.current
              ? Promise.reject(updateError.current)
              : Promise.resolve([{ affectedRows: 1 }])
          )),
        };
      }),
    })),
    insert: vi.fn(() => ({
      values: vi.fn((row: Record<string, unknown>) => {
        insertedRows.push(row);
        const promise = Promise.resolve([{ affectedRows: 1 }]);
        return Object.assign(promise, {
          onConflictDoNothing: vi.fn(() => Promise.resolve([{ affectedRows: 1 }])),
        });
      }),
    })),
    delete: vi.fn(() => ({
      where: vi.fn(() => Promise.resolve([{ affectedRows: 0 }])),
    })),
    batch: vi.fn(async (queries: Promise<unknown>[]) => {
      const results = await Promise.all(queries).catch((err) => {
        insertedRows.length = 0;
        updatedSets.length = 0;
        throw err;
      });
      return results;
    }),
  };
}

describe('audited manual payment approval', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insertedRows.length = 0;
    updatedSets.length = 0;
    paymentState.status = 'verifying';
    updateError.current = null;
    isDuplicateKeyError.mockReturnValue(false);
    dbTransaction.mockImplementation(async (work) => work(transactionAdapter()));
  });

  it('audits the first authorized completion and writes no measurement fact', async () => {
    const result = await fulfillManualPayment({
      paymentId: 'payment-1',
      allowedMethod: 'promptpay',
      actorId: 'admin-1',
      reason: 'ตรวจสอบหลักฐานกับธนาคารแล้ว',
    });

    expect(result.status).toBe('fulfilled');
    expect(insertedRows).toContainEqual(expect.objectContaining({
      userId: 'admin-1',
      entityType: 'payment',
      entityId: 'payment-1',
    }));
    expect(insertedRows).not.toContainEqual(expect.objectContaining({ eventName: expect.anything() }));
  });

  it('persists trimmed promptpayTransRef when provided', async () => {
    const result = await fulfillManualPayment({
      paymentId: 'payment-1',
      allowedMethod: 'promptpay',
      actorId: 'admin-1',
      reason: 'ตรวจสอบหลักฐานกับธนาคารแล้ว',
      promptpayTransRef: '  SLIP-REF-123  ',
    });

    expect(result.status).toBe('fulfilled');
    if (result.status === 'fulfilled') {
      expect(result.payment.promptpayTransRef).toBe('SLIP-REF-123');
    }
    expect(updatedSets[0]).toMatchObject({
      status: 'completed',
      promptpayTransRef: 'SLIP-REF-123',
    });
  });

  it('maps duplicate promptpayTransRef errors to DUPLICATE_SLIP_REFERENCE', async () => {
    updateError.current = new Error('ER_DUP_ENTRY: uq_payments_promptpay_trans_ref');
    isDuplicateKeyError.mockReturnValue(true);

    const result = await fulfillManualPayment({
      paymentId: 'payment-1',
      actorId: 'admin-1',
      reason: 'ตรวจสอบหลักฐานกับธนาคารแล้ว',
      promptpayTransRef: 'SLIP-REF-DUP',
    });

    expect(result).toEqual({
      status: 'rejected',
      code: 'DUPLICATE_SLIP_REFERENCE',
      retryable: false,
    });
    expect(insertedRows).toHaveLength(0);
  });

  it('rejects empty or overlong promptpayTransRef before starting a transaction', async () => {
    const emptyResult = await fulfillManualPayment({
      paymentId: 'payment-1',
      actorId: 'admin-1',
      reason: 'ตรวจสอบหลักฐานกับธนาคารแล้ว',
      promptpayTransRef: '   ',
    });
    expect(emptyResult).toEqual({
      status: 'rejected',
      code: 'INVALID_SLIP_REFERENCE',
      retryable: false,
    });

    const overlongResult = await fulfillManualPayment({
      paymentId: 'payment-1',
      actorId: 'admin-1',
      reason: 'ตรวจสอบหลักฐานกับธนาคารแล้ว',
      promptpayTransRef: 'x'.repeat(256),
    });
    expect(overlongResult).toEqual({
      status: 'rejected',
      code: 'INVALID_SLIP_REFERENCE',
      retryable: false,
    });
    expect(dbTransaction).not.toHaveBeenCalled();
  });

  it('treats a retry of an already-completed payment as a no-op', async () => {
    paymentState.status = 'completed';

    const result = await fulfillManualPayment({
      paymentId: 'payment-1',
      allowedMethod: 'promptpay',
      actorId: 'admin-1',
      reason: 'ตรวจสอบซ้ำตามคำขอผู้เรียน',
    });

    expect(result.status).toBe('already_fulfilled');
    expect(insertedRows).toHaveLength(0);
  });

  it('rejects missing audit context before touching payment authority', async () => {
    const result = await fulfillManualPayment({
      paymentId: 'payment-1',
      actorId: '',
      reason: 'no',
    });

    expect(result).toEqual({
      status: 'rejected', code: 'INVALID_AUDIT_CONTEXT', retryable: false,
    });
    expect(dbTransaction).not.toHaveBeenCalled();
  });
});
