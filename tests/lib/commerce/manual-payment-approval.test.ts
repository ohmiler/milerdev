import { beforeEach, describe, expect, it, vi } from 'vitest';

const { dbTransaction, insertedEntries, updatedSets, paymentState, isPromptPayTransRefDuplicateError, updateError } = vi.hoisted(() => ({
  dbTransaction: vi.fn(),
  insertedEntries: [] as Array<{ table: unknown; params: unknown[] }>,
  updatedSets: [] as Array<Record<string, unknown>>,
  paymentState: { status: 'verifying' as 'verifying' | 'completed' },
  isPromptPayTransRefDuplicateError: vi.fn().mockReturnValue(false),
  updateError: { current: null as Error | null },
}));

vi.mock('@/lib/db/safe-insert', () => ({
  isDuplicateKeyError: isPromptPayTransRefDuplicateError,
  isStripeEventDuplicateError: vi.fn().mockReturnValue(false),
  isPromptPayTransRefDuplicateError,
}));
vi.mock('@/lib/db', () => ({ db: { transaction: dbTransaction } }));

import { auditLogs, enrollments } from '@/lib/db/schema';
import { fulfillManualPayment } from '@/lib/commerce/payment-fulfillment';

function collectSqlScalars(node: unknown, out: unknown[] = []): unknown[] {
  if (node === null || node === undefined) return out;
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
    out.push(node);
    return out;
  }
  if (typeof node !== 'object') return out;
  if ('value' in node && !Array.isArray((node as { value: unknown }).value)) {
    const val = (node as { value: unknown }).value;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      out.push(val);
    }
    return out;
  }
  if ('queryChunks' in node && Array.isArray((node as { queryChunks: unknown[] }).queryChunks)) {
    for (const chunk of (node as { queryChunks: unknown[] }).queryChunks) {
      if (chunk && typeof chunk === 'object' && 'value' in chunk && Array.isArray((chunk as { value: unknown }).value)) {
        continue;
      }
      collectSqlScalars(chunk, out);
    }
  }
  return out;
}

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
    insert: vi.fn((table: unknown) => ({
      values: vi.fn((row: Record<string, unknown>) => {
        insertedEntries.push({ table, params: Object.values(row) });
        const promise = Promise.resolve([{ affectedRows: 1 }]);
        return Object.assign(promise, {
          onConflictDoNothing: vi.fn(() => Promise.resolve([{ affectedRows: 1 }])),
        });
      }),
      select: vi.fn((selectSql: unknown) => {
        insertedEntries.push({ table, params: collectSqlScalars(selectSql) });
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
        insertedEntries.length = 0;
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
    insertedEntries.length = 0;
    updatedSets.length = 0;
    paymentState.status = 'verifying';
    updateError.current = null;
    isPromptPayTransRefDuplicateError.mockReturnValue(false);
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
    expect(insertedEntries).toContainEqual(expect.objectContaining({
      table: auditLogs,
      params: expect.arrayContaining(['admin-1', 'payment', 'payment-1']),
    }));
    expect(insertedEntries.every((entry) => entry.table === enrollments || entry.table === auditLogs)).toBe(true);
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
    isPromptPayTransRefDuplicateError.mockReturnValue(true);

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
    expect(insertedEntries).toHaveLength(0);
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
    expect(insertedEntries).toHaveLength(0);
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
