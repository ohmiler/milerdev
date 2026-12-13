import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';

const mocks = vi.hoisted(() => ({
  dbSelect: vi.fn(),
  dbTransaction: vi.fn(),
  isDuplicateKeyError: vi.fn(),
  grantedCourseIds: vi.fn(),
  hasOtherRecordedGrant: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    select: mocks.dbSelect,
    transaction: mocks.dbTransaction,
  },
}));
vi.mock('@/lib/db/safe-insert', () => ({
  isDuplicateKeyError: mocks.isDuplicateKeyError,
}));
vi.mock('@/lib/commerce/payment-grants', () => ({
  grantedCourseIds: mocks.grantedCourseIds,
  hasOtherRecordedGrant: mocks.hasOtherRecordedGrant,
}));

import {
  auditLogs,
  bundleCourses,
  enrollments,
  payments,
  stripeEvents,
  users,
} from '@/lib/db/schema';
import {
  handleStripeChargeDisputeCreated,
  handleStripeChargeRefunded,
} from '@/lib/commerce/stripe-refund-handler';

type PaymentRow = {
  id: string;
  userId: string | null;
  courseId: string | null;
  bundleId: string | null;
  amount: string;
  currency: string;
  method: 'stripe' | 'promptpay' | 'bank_transfer';
  stripePaymentId: string | null;
  slipUrl: string | null;
  promptpayTransRef: string | null;
  itemTitle: string | null;
  status: 'pending' | 'completed' | 'failed' | 'refunded' | 'verifying';
  retryCount: number | null;
  lastRetryAt: Date | null;
  createdAt: Date | null;
};

function makePayment(overrides: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id: 'pay-1',
    userId: 'user-1',
    courseId: 'course-1',
    bundleId: null,
    amount: '990.00',
    currency: 'THB',
    method: 'stripe',
    stripePaymentId: 'pi_test_1',
    slipUrl: null,
    promptpayTransRef: null,
    itemTitle: 'Course One',
    status: 'completed',
    retryCount: 0,
    lastRetryAt: null,
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    ...overrides,
  };
}

function makeCharge(overrides: Partial<Stripe.Charge> = {}): Stripe.Charge {
  return {
    id: 'ch_test_1',
    object: 'charge',
    amount: 99_000,
    amount_refunded: 99_000,
    refunded: true,
    payment_intent: 'pi_test_1',
    ...overrides,
  } as unknown as Stripe.Charge;
}

function makeDispute(overrides: Partial<Stripe.Dispute> = {}): Stripe.Dispute {
  return {
    id: 'dp_test_1',
    object: 'dispute',
    payment_intent: 'pi_test_1',
    ...overrides,
  } as unknown as Stripe.Dispute;
}

interface MockTxOptions {
  payment: PaymentRow | null;
  candidate?: { id: string; userId: string | null } | null;
  bundleCourseIds?: string[];
  directEntitlementCounts?: number[];
  bundleEntitlementCounts?: number[];
  stripeEventInsertError?: Error;
  paymentUpdateAffectedRows?: number;
  enrollmentAffectedRows?: number;
  enrollmentAffectedRowsQueue?: number[];
}

function setupPreLookup(candidate: { id: string; userId: string | null } | null) {
  mocks.dbSelect.mockReturnValue({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => (candidate ? [candidate] : [])),
      })),
    })),
  });
}

function createMockTx(options: MockTxOptions) {
  const inserted: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  const updated: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  const deletedTables: unknown[] = [];
  const lockOrder: string[] = [];
  let directIdx = 0;
  let bundleIdx = 0;
  let enrollmentAffectedIdx = 0;
  const nextEnrollmentAffected = () => (
    options.enrollmentAffectedRowsQueue
      ? (options.enrollmentAffectedRowsQueue[enrollmentAffectedIdx++] ?? 0)
      : (options.enrollmentAffectedRows ?? 1)
  );

  const candidate = options.candidate !== undefined
    ? options.candidate
    : options.payment
      ? { id: options.payment.id, userId: options.payment.userId }
      : null;
  setupPreLookup(candidate);

  const tx = {
    select: vi.fn((projection?: Record<string, unknown>) => ({
      from: vi.fn((table: unknown) => {
        if (table === users) {
          return {
            where: vi.fn(() => ({
              limit: vi.fn(async () => {
                lockOrder.push('users:update');
                return candidate?.userId ? [{ id: candidate.userId }] : [];
              }),
            })),
          };
        }

        if (table === payments) {
          // 1. User-scoped target+peers lock: .where(...).orderBy(...).for('update')
          // 2. Null-user PK lock fallback: .where(...).limit(1).for('update')
          // 3. Direct entitlement count: .where(...)
          // 4. Bundle entitlement count: .innerJoin(...).where(...)
          return {
            where: vi.fn(() => {
              if (projection && 'count' in projection) {
                const count = options.directEntitlementCounts?.[directIdx++] ?? 0;
                return Promise.resolve([{ count }]);
              }
              return {
                orderBy: vi.fn(async () => {
                  lockOrder.push('payments_ordered:update');
                  return options.payment && options.payment.userId ? [options.payment] : [];
                }),
                limit: vi.fn(async () => {
                  lockOrder.push('payments_pk:update');
                  return options.payment ? [options.payment] : [];
                }),
              };
            }),
            innerJoin: vi.fn(() => ({
              where: vi.fn(() => {
                const count = options.bundleEntitlementCounts?.[bundleIdx++] ?? 0;
                return Promise.resolve([{ count }]);
              }),
            })),
          };
        }

        if (table === bundleCourses) {
          return {
            where: vi.fn(async () =>
              (options.bundleCourseIds ?? []).map((courseId) => ({ courseId })),
            ),
          };
        }

        throw new Error('Unexpected select table in unit test');
      }),
    })),

    insert: vi.fn((table: unknown) => ({
      values: vi.fn((values: Record<string, unknown>) => {
        if (table === stripeEvents && options.stripeEventInsertError) {
          return Promise.reject(options.stripeEventInsertError);
        }
        inserted.push({ table, values });
        return Promise.resolve([{ affectedRows: 1 }]);
      }),
    })),

    update: vi.fn((table: unknown) => ({
      set: vi.fn((values: Record<string, unknown>) => ({
        where: vi.fn(() => {
          updated.push({ table, values });
          if (table === payments) {
            return Promise.resolve([{ affectedRows: options.paymentUpdateAffectedRows ?? 1 }]);
          }
          return Promise.resolve([{ affectedRows: nextEnrollmentAffected() }]);
        }),
      })),
    })),

    delete: vi.fn((table: unknown) => ({
      where: vi.fn(() => {
        deletedTables.push(table);
        return Promise.resolve([{ affectedRows: nextEnrollmentAffected() }]);
      }),
    })),

    batch: vi.fn(async (queries: Promise<unknown>[]) => {
      const results = await Promise.all(queries).catch((err) => {
        inserted.length = 0;
        updated.length = 0;
        deletedTables.length = 0;
        throw err;
      });
      return results;
    }),
  };

  return { tx, inserted, updated, deletedTables, lockOrder };
}

describe('handleStripeChargeRefunded', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isDuplicateKeyError.mockReturnValue(false);
    mocks.grantedCourseIds.mockResolvedValue([]);
    mocks.hasOtherRecordedGrant.mockResolvedValue(false);
  });

  it('ignores partial refunds without querying or opening a transaction', async () => {
    const partialCases: Array<Partial<Stripe.Charge>> = [
      { refunded: false, amount: 99_000, amount_refunded: 50_000 },
      { refunded: true, amount: 99_000, amount_refunded: 50_000 },
      { refunded: false, amount: 99_000, amount_refunded: 99_000 },
      { refunded: true, amount: 0, amount_refunded: 0 },
      { refunded: true, amount: Number.NaN, amount_refunded: 99_000 },
    ];

    for (const overrides of partialCases) {
      const result = await handleStripeChargeRefunded({
        charge: makeCharge(overrides),
        event: { id: 'evt_partial', type: 'charge.refunded' },
      });
      expect(result).toEqual({ status: 'ignored_partial_refund' });
    }

    expect(mocks.dbSelect).not.toHaveBeenCalled();
    expect(mocks.dbTransaction).not.toHaveBeenCalled();
  });

  it('returns ignored_no_payment_intent when charge has no payment_intent', async () => {
    for (const paymentIntent of [null, '', '   ', { id: '' }]) {
      const result = await handleStripeChargeRefunded({
        charge: makeCharge({ payment_intent: paymentIntent as never }),
        event: { id: 'evt_no_pi', type: 'charge.refunded' },
      });
      expect(result).toEqual({ status: 'ignored_no_payment_intent' });
    }

    expect(mocks.dbSelect).not.toHaveBeenCalled();
    expect(mocks.dbTransaction).not.toHaveBeenCalled();
  });

  it('returns payment_not_found without opening a locking transaction when no payment matches', async () => {
    createMockTx({ payment: null });

    const result = await handleStripeChargeRefunded({
      charge: makeCharge(),
      event: { id: 'evt_missing_pay', type: 'charge.refunded' },
    });

    expect(result).toEqual({ status: 'payment_not_found' });
    expect(mocks.dbSelect).toHaveBeenCalledTimes(1);
    expect(mocks.dbTransaction).not.toHaveBeenCalled();
  });

  it('locks user then PK-ordered payments, revokes single-course enrollment, records event, and writes audit log on full refund', async () => {
    const harness = createMockTx({ payment: makePayment() });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeRefunded({
      charge: makeCharge({ payment_intent: { id: 'pi_test_1' } as Stripe.PaymentIntent }),
      event: { id: 'evt_refund_1', type: 'charge.refunded' },
    });

    expect(result).toEqual({
      status: 'refunded',
      paymentId: 'pay-1',
      revokedCourseIds: ['course-1'],
    });
    expect(harness.lockOrder).toEqual(['users:update', 'payments_ordered:update']);
    expect(harness.inserted).toContainEqual({
      table: stripeEvents,
      values: expect.objectContaining({
        id: 'evt_refund_1',
        type: 'charge.refunded',
        paymentId: 'pay-1',
        processedAt: expect.any(Date),
      }),
    });
    expect(harness.updated).toEqual([
      { table: payments, values: { status: 'refunded' } },
    ]);
    expect(harness.deletedTables).toEqual([enrollments]);
    expect(harness.inserted).toContainEqual({
      table: auditLogs,
      values: {
        userId: null,
        action: 'update',
        entityType: 'payment',
        entityId: 'pay-1',
        oldValue: 'status: completed',
        newValue: 'status: refunded; reason: Stripe full refund webhook',
      },
    });
  });

  it('checks recorded grants and current bundle courses, preserving courses backed by another completed payment', async () => {
    const harness = createMockTx({
      payment: makePayment({ courseId: null, bundleId: 'bundle-1' }),
      bundleCourseIds: ['course-a', 'course-b'],
      // SQL WHERE NOT EXISTS deletes course-removed (1 row) and leaves course-a untouched (0 rows).
      enrollmentAffectedRowsQueue: [1, 0],
    });
    mocks.grantedCourseIds.mockResolvedValue(['course-removed', 'course-a']);
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeRefunded({
      charge: makeCharge(),
      event: { id: 'evt_bundle_refund', type: 'charge.refunded' },
    });

    expect(result).toEqual({
      status: 'refunded',
      paymentId: 'pay-1',
      revokedCourseIds: ['course-removed'],
    });
    expect(harness.deletedTables).toEqual([enrollments, enrollments]);
  });

  it('commits stripeEvents dedupe row and returns already_handled when payment is not completed', async () => {
    const harness = createMockTx({ payment: makePayment({ status: 'refunded' }) });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeRefunded({
      charge: makeCharge(),
      event: { id: 'evt_already_refunded', type: 'charge.refunded' },
    });

    expect(result).toEqual({ status: 'already_handled' });
    expect(harness.inserted).toHaveLength(1);
    expect(harness.inserted[0].table).toBe(stripeEvents);
    expect(harness.updated).toHaveLength(0);
    expect(harness.deletedTables).toHaveLength(0);
  });

  it('returns replayed when stripeEvents insert hits a duplicate key error', async () => {
    const dupError = new Error('Duplicate entry');
    const harness = createMockTx({
      payment: makePayment(),
      stripeEventInsertError: dupError,
    });
    mocks.isDuplicateKeyError.mockImplementation((err) => err === dupError);
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeRefunded({
      charge: makeCharge(),
      event: { id: 'evt_replay', type: 'charge.refunded' },
    });

    expect(result).toEqual({ status: 'replayed' });
    expect(harness.updated).toHaveLength(0);
    expect(harness.deletedTables).toHaveLength(0);
  });

  it('locks strictly by PK and transitions payment when userId is null (deleted user)', async () => {
    const harness = createMockTx({ payment: makePayment({ userId: null }) });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeRefunded({
      charge: makeCharge(),
      event: { id: 'evt_null_user', type: 'charge.refunded' },
    });

    expect(result).toEqual({
      status: 'refunded',
      paymentId: 'pay-1',
      revokedCourseIds: [],
    });
    expect(harness.lockOrder).toEqual(['payments_pk:update']);
    expect(harness.updated).toEqual([{ table: payments, values: { status: 'refunded' } }]);
    expect(harness.deletedTables).toHaveLength(0);
    expect(harness.inserted.some((entry) => entry.table === auditLogs)).toBe(true);
  });

  it('falls back to PK lock if user was deleted between pre-lookup and transaction lock', async () => {
    const harness = createMockTx({
      candidate: { id: 'pay-1', userId: 'user-1' },
      payment: makePayment({ userId: null }),
    });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeRefunded({
      charge: makeCharge(),
      event: { id: 'evt_deleted_user_race', type: 'charge.refunded' },
    });

    expect(result).toEqual({
      status: 'refunded',
      paymentId: 'pay-1',
      revokedCourseIds: [],
    });
    expect(harness.lockOrder).toEqual(['users:update', 'payments_ordered:update', 'payments_pk:update']);
    expect(harness.updated).toEqual([{ table: payments, values: { status: 'refunded' } }]);
  });
});

describe('handleStripeChargeDisputeCreated', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isDuplicateKeyError.mockReturnValue(false);
    mocks.grantedCourseIds.mockResolvedValue([]);
    mocks.hasOtherRecordedGrant.mockResolvedValue(false);
  });

  it('returns ignored_no_payment_intent when dispute has no payment_intent', async () => {
    const result = await handleStripeChargeDisputeCreated({
      dispute: makeDispute({ payment_intent: null }),
      event: { id: 'evt_dp_no_pi', type: 'charge.dispute.created' },
    });

    expect(result).toEqual({ status: 'ignored_no_payment_intent' });
    expect(mocks.dbSelect).not.toHaveBeenCalled();
    expect(mocks.dbTransaction).not.toHaveBeenCalled();
  });

  it('locks user then PK-ordered payments, transitions payment to refunded, sets revokedAt, and writes audit log', async () => {
    const harness = createMockTx({ payment: makePayment() });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeDisputeCreated({
      dispute: makeDispute({ payment_intent: { id: 'pi_test_1' } as Stripe.PaymentIntent }),
      event: { id: 'evt_dispute_1', type: 'charge.dispute.created' },
    });

    expect(result).toEqual({
      status: 'disputed',
      paymentId: 'pay-1',
      revokedCourseIds: ['course-1'],
    });
    expect(harness.lockOrder).toEqual(['users:update', 'payments_ordered:update']);
    expect(harness.deletedTables).toHaveLength(0);
    expect(harness.updated).toEqual([
      { table: payments, values: { status: 'refunded' } },
      { table: enrollments, values: { revokedAt: expect.any(Date) } },
    ]);
    expect(harness.inserted).toContainEqual({
      table: stripeEvents,
      values: expect.objectContaining({
        id: 'evt_dispute_1',
        type: 'charge.dispute.created',
        paymentId: 'pay-1',
      }),
    });
    expect(harness.inserted).toContainEqual({
      table: auditLogs,
      values: {
        userId: null,
        action: 'update',
        entityType: 'payment',
        entityId: 'pay-1',
        oldValue: 'status: completed',
        newValue: 'status: refunded; reason: Stripe chargeback dispute created',
      },
    });
  });

  it('preserves bundle courses covered by another completed bundle payment on dispute', async () => {
    const harness = createMockTx({
      payment: makePayment({ courseId: null, bundleId: 'bundle-1' }),
      bundleCourseIds: ['course-1', 'course-2'],
      // SQL WHERE NOT EXISTS revokes course-1 (1 row) and preserves course-2 (0 rows).
      enrollmentAffectedRowsQueue: [1, 0],
    });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeDisputeCreated({
      dispute: makeDispute(),
      event: { id: 'evt_dispute_bundle', type: 'charge.dispute.created' },
    });

    expect(result).toEqual({
      status: 'disputed',
      paymentId: 'pay-1',
      revokedCourseIds: ['course-1'],
    });
    expect(harness.deletedTables).toHaveLength(0);
    expect(harness.updated.filter((entry) => entry.table === enrollments)).toHaveLength(2);
  });

  it('returns replayed on duplicate dispute event id without mutating records', async () => {
    const dupError = new Error('Duplicate entry');
    const harness = createMockTx({
      payment: makePayment(),
      stripeEventInsertError: dupError,
    });
    mocks.isDuplicateKeyError.mockImplementation((err) => err === dupError);
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeDisputeCreated({
      dispute: makeDispute(),
      event: { id: 'evt_dispute_replay', type: 'charge.dispute.created' },
    });

    expect(result).toEqual({ status: 'replayed' });
    expect(harness.updated).toHaveLength(0);
    expect(harness.deletedTables).toHaveLength(0);
  });

  it('returns already_handled for failed payments while keeping stripeEvents dedupe row', async () => {
    const harness = createMockTx({ payment: makePayment({ status: 'failed' }) });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeDisputeCreated({
      dispute: makeDispute(),
      event: { id: 'evt_dispute_failed', type: 'charge.dispute.created' },
    });

    expect(result).toEqual({ status: 'already_handled' });
    expect(harness.inserted).toHaveLength(1);
    expect(harness.inserted[0].table).toBe(stripeEvents);
    expect(harness.updated).toHaveLength(0);
  });

  it('returns retryable_unfulfilled without recording stripeEvents when payment is still pending', async () => {
    const harness = createMockTx({ payment: makePayment({ status: 'pending' }) });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeDisputeCreated({
      dispute: makeDispute(),
      event: { id: 'evt_dispute_pending', type: 'charge.dispute.created' },
    });

    expect(result).toEqual({ status: 'retryable_unfulfilled', paymentId: 'pay-1' });
    expect(harness.inserted).toHaveLength(0);
    expect(harness.updated).toHaveLength(0);
  });

  it('records dispute audit log and runs revocation check without re-updating payment when already refunded', async () => {
    const harness = createMockTx({
      payment: makePayment({ status: 'refunded' }),
      enrollmentAffectedRows: 0,
    });
    mocks.dbTransaction.mockImplementation(async (fn) => fn(harness.tx));

    const result = await handleStripeChargeDisputeCreated({
      dispute: makeDispute(),
      event: { id: 'evt_dispute_after_refund', type: 'charge.dispute.created' },
    });

    expect(result).toEqual({
      status: 'disputed',
      paymentId: 'pay-1',
      revokedCourseIds: [],
    });
    expect(harness.updated.some((entry) => entry.table === payments)).toBe(false);
    expect(harness.inserted).toContainEqual({
      table: auditLogs,
      values: {
        userId: null,
        action: 'update',
        entityType: 'payment',
        entityId: 'pay-1',
        oldValue: 'status: refunded',
        newValue: 'status: refunded; reason: Stripe chargeback dispute created',
      },
    });
  });
});
