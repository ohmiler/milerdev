import { beforeEach, describe, expect, it, vi } from 'vitest';

const { dbTransaction, insertedEntries, paymentState, isStripeEventDuplicateError } = vi.hoisted(() => ({
  dbTransaction: vi.fn(),
  insertedEntries: [] as Array<{ table: unknown; params: unknown[] }>,
  paymentState: { status: 'pending' as 'pending' | 'completed' },
  isStripeEventDuplicateError: vi.fn(),
}));

vi.mock('@/lib/db/safe-insert', () => ({
  isDuplicateKeyError: isStripeEventDuplicateError,
  isStripeEventDuplicateError,
  isPromptPayTransRefDuplicateError: vi.fn().mockReturnValue(false),
}));
vi.mock('@/lib/db', () => ({ db: { transaction: dbTransaction } }));

import { enrollments, paymentCourseGrants } from '@/lib/db/schema';
import { fulfillStripeCheckoutSession } from '@/lib/commerce/payment-fulfillment';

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
        continue; // StringChunk raw SQL text
      }
      collectSqlScalars(chunk, out);
    }
  }
  return out;
}

const payment = () => ({
  id: 'pay-1',
  userId: 'user-1',
  courseId: 'course-1',
  bundleId: null,
  amount: '990.00',
  currency: 'THB',
  method: 'stripe',
  stripePaymentId: paymentState.status === 'completed' ? 'pi_test' : null,
  slipUrl: null,
  promptpayTransRef: null,
  itemTitle: 'Course One',
  status: paymentState.status,
  retryCount: 0,
  lastRetryAt: null,
  createdAt: new Date('2026-08-31T08:00:00.000Z'),
});

const session = {
  metadata: {
    paymentId: 'pay-1',
    userId: 'user-1',
    courseId: 'course-1',
    type: 'course',
  },
  payment_intent: 'pi_test',
  payment_status: 'paid',
  amount_total: 99_000,
  currency: 'thb',
};

function transactionAdapter() {
  return {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        // Fulfillment reads the payment with .limit(1).for('update').
        where: vi.fn(() => ({
          limit: vi.fn(() => Object.assign(Promise.resolve([payment()]), { for: vi.fn().mockResolvedValue([payment()]) })),
        })),
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ affectedRows: 1 }]) })),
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
      where: vi.fn().mockResolvedValue([{ affectedRows: 0 }]),
    })),
    batch: vi.fn(async (queries: Promise<unknown>[]) => Promise.all(queries)),
    query: {
      courses: {
        findFirst: vi.fn().mockResolvedValue({ title: 'Course One', slug: 'course-one' }),
      },
    },
  };
}

describe('Stripe checkout fulfillment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insertedEntries.length = 0;
    paymentState.status = 'pending';
    isStripeEventDuplicateError.mockReturnValue(false);
    dbTransaction.mockImplementation(async (work) => work(transactionAdapter()));
  });

  it('grants access on the first pending-to-completed transition and writes no measurement fact', async () => {
    const result = await fulfillStripeCheckoutSession({ session: session as never });

    expect(result.status).toBe('fulfilled');
    expect(insertedEntries).toContainEqual(expect.objectContaining({
      table: enrollments,
      params: expect.arrayContaining(['user-1', 'course-1']),
    }));
    expect(insertedEntries).toHaveLength(1);
  });

  it('reports an already-fulfilled success-page render without granting again', async () => {
    paymentState.status = 'completed';

    const result = await fulfillStripeCheckoutSession({ session: session as never });

    expect(result.status).toBe('already_fulfilled');
    expect(insertedEntries.every((entry) => entry.table === enrollments)).toBe(true);
  });

  it('treats a duplicate webhook event as a replay', async () => {
    isStripeEventDuplicateError.mockReturnValue(true);
    dbTransaction.mockRejectedValue(new Error('duplicate Stripe event'));

    const result = await fulfillStripeCheckoutSession({
      session: session as never,
      event: { id: 'evt-1', type: 'checkout.session.completed' },
    });

    expect(result).toEqual({ status: 'replayed' });
    expect(insertedEntries).toHaveLength(0);
  });

  it('repairs an already-completed bundle strictly from recorded grants without querying bundle_courses or appending grants', async () => {
    const bundlePayment = {
      ...payment(),
      courseId: null,
      bundleId: 'bundle-1',
      status: 'completed' as const,
      stripePaymentId: 'pi_bundle',
    };
    const bundleSession = {
      metadata: {
        paymentId: 'pay-1',
        userId: 'user-1',
        bundleId: 'bundle-1',
        type: 'bundle',
      },
      payment_intent: 'pi_bundle',
      payment_status: 'paid',
      amount_total: 99_000,
      currency: 'thb',
    };

    const innerJoinMock = vi.fn();
    const onDuplicateKeyUpdateMock = vi.fn().mockResolvedValue(undefined);
    let selectCall = 0;

    dbTransaction.mockImplementationOnce(async (work) => work({
      select: vi.fn(() => {
        selectCall += 1;
        if (selectCall === 1) {
          return {
            from: vi.fn(() => ({
              where: vi.fn(() => ({
                limit: vi.fn(() => Object.assign(Promise.resolve([bundlePayment]), {
                  for: vi.fn().mockResolvedValue([bundlePayment]),
                })),
              })),
            })),
          };
        }
        if (selectCall === 2) {
          // Call 2: grantedCourseIds(tx, payment.id)
          return {
            from: vi.fn(() => ({
              where: vi.fn().mockResolvedValue([{ courseId: 'course-1' }, { courseId: 'course-2' }]),
              innerJoin: innerJoinMock,
            })),
          };
        }
        if (selectCall === 3) {
          // Call 3: bundles title lookup for replay email details
          return {
            from: vi.fn(() => ({
              where: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue([{ title: 'Recorded Bundle' }]),
              })),
            })),
          };
        }
        // Call 4: granted courses slug lookup for replay email details
        return {
          from: vi.fn(() => ({
            where: vi.fn().mockResolvedValue([
              { id: 'course-1', slug: 'course-one' },
              { id: 'course-2', slug: 'course-two' },
            ]),
          })),
        };
      }),
      update: vi.fn(),
      insert: vi.fn((table: unknown) => ({
        select: vi.fn((selectSql: unknown) => {
          if (table === paymentCourseGrants) {
            onDuplicateKeyUpdateMock(selectSql);
          } else {
            insertedEntries.push({ table, params: collectSqlScalars(selectSql) });
          }
          return Object.assign(Promise.resolve([{ affectedRows: 1 }]), {
            onConflictDoNothing: vi.fn(() => Promise.resolve([{ affectedRows: 1 }])),
          });
        }),
      })),
      delete: vi.fn(() => ({
        where: vi.fn().mockResolvedValue([{ affectedRows: 0 }]),
      })),
      batch: vi.fn(async (queries: Promise<unknown>[]) => Promise.all(queries)),
    }));

    const result = await fulfillStripeCheckoutSession({ session: bundleSession as never });

    expect(result.status).toBe('already_fulfilled');
    if (result.status === 'already_fulfilled') {
      expect(result.emailDetails).toEqual({
        title: 'Recorded Bundle',
        courseCount: 2,
        firstCourseSlug: 'course-one',
      });
    }
    expect(innerJoinMock).not.toHaveBeenCalled();
    expect(onDuplicateKeyUpdateMock).not.toHaveBeenCalled();
    expect(insertedEntries).toHaveLength(2);
    expect(insertedEntries).toContainEqual(expect.objectContaining({
      table: enrollments,
      params: expect.arrayContaining(['user-1', 'course-1']),
    }));
    expect(insertedEntries).toContainEqual(expect.objectContaining({
      table: enrollments,
      params: expect.arrayContaining(['user-1', 'course-2']),
    }));
  });

  it('preserves legacy fallback when an already-completed bundle has no recorded grants yet', async () => {
    const bundlePayment = {
      ...payment(),
      courseId: null,
      bundleId: 'bundle-1',
      status: 'completed' as const,
      stripePaymentId: 'pi_bundle_legacy',
    };
    const bundleSession = {
      metadata: {
        paymentId: 'pay-1',
        userId: 'user-1',
        bundleId: 'bundle-1',
        type: 'bundle',
      },
      payment_intent: 'pi_bundle_legacy',
      payment_status: 'paid',
      amount_total: 99_000,
      currency: 'thb',
    };

    const onDuplicateKeyUpdateMock = vi.fn().mockResolvedValue(undefined);
    let selectCall = 0;

    dbTransaction.mockImplementationOnce(async (work) => work({
      select: vi.fn(() => {
        selectCall += 1;
        if (selectCall === 1) {
          return {
            from: vi.fn(() => ({
              where: vi.fn(() => ({
                limit: vi.fn(() => Object.assign(Promise.resolve([bundlePayment]), {
                  for: vi.fn().mockResolvedValue([bundlePayment]),
                })),
              })),
            })),
          };
        }
        if (selectCall === 2) {
          // grantedCourseIds returns empty for legacy pre-grants payment
          return {
            from: vi.fn(() => ({
              where: vi.fn().mockResolvedValue([]),
            })),
          };
        }
        if (selectCall === 3) {
          // fallback bundle_courses join
          return {
            from: vi.fn(() => ({
              innerJoin: vi.fn(() => ({
                where: vi.fn().mockResolvedValue([
                  { courseId: 'course-1', courseSlug: 'course-one' },
                  { courseId: 'course-2', courseSlug: 'course-two' },
                ]),
              })),
            })),
          };
        }
        // bundle lookup
        return {
          from: vi.fn(() => ({
            where: vi.fn(() => ({
              limit: vi.fn().mockResolvedValue([{ id: 'bundle-1', title: 'Legacy Bundle' }]),
            })),
          })),
        };
      }),
      update: vi.fn(),
      insert: vi.fn((table: unknown) => ({
        select: vi.fn((selectSql: unknown) => {
          if (table === paymentCourseGrants) {
            onDuplicateKeyUpdateMock(collectSqlScalars(selectSql));
          } else {
            insertedEntries.push({ table, params: collectSqlScalars(selectSql) });
          }
          return Object.assign(Promise.resolve([{ affectedRows: 1 }]), {
            onConflictDoNothing: vi.fn(() => Promise.resolve([{ affectedRows: 1 }])),
          });
        }),
      })),
      delete: vi.fn(() => ({
        where: vi.fn().mockResolvedValue([{ affectedRows: 0 }]),
      })),
      batch: vi.fn(async (queries: Promise<unknown>[]) => Promise.all(queries)),
    }));

    const result = await fulfillStripeCheckoutSession({ session: bundleSession as never });

    expect(result.status).toBe('already_fulfilled');
    expect(onDuplicateKeyUpdateMock).toHaveBeenCalledTimes(2);
    expect(insertedEntries).toContainEqual(expect.objectContaining({
      table: enrollments,
      params: expect.arrayContaining(['user-1', 'course-1']),
    }));
    expect(insertedEntries).toContainEqual(expect.objectContaining({
      table: enrollments,
      params: expect.arrayContaining(['user-1', 'course-2']),
    }));
  });
});
