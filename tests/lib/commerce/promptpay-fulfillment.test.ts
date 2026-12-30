import { beforeEach, describe, expect, it, vi } from 'vitest';

const selectQueue: unknown[][] = [];
const inserted: unknown[] = [];
const updates: unknown[] = [];

function queryChain(result: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const method of ['from', 'innerJoin', 'where']) chain[method] = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(result));
  chain.for = vi.fn(() => Promise.resolve(result));
  chain.then = (resolve: (value: unknown[]) => unknown) => Promise.resolve(resolve(result));
  return chain;
}

const tx = {
  select: vi.fn(() => queryChain(selectQueue.shift() ?? [])),
  update: vi.fn(() => ({
    set: vi.fn((value: unknown) => {
      updates.push(value);
      return { where: vi.fn(() => Promise.resolve([{ affectedRows: 1 }])) };
    }),
  })),
  insert: vi.fn(() => ({
    values: vi.fn((value: unknown) => {
      inserted.push(value);
      const promise = Promise.resolve([{ affectedRows: 1 }]);
      return Object.assign(promise, {
        onConflictDoNothing: vi.fn(() => Promise.resolve([{ affectedRows: 1 }])),
      });
    }),
  })),
  delete: vi.fn(() => ({
    where: vi.fn(() => Promise.resolve([{ affectedRows: 0 }])),
  })),
  batch: vi.fn(async (queries: Promise<unknown>[]) => Promise.all(queries)),
};

vi.mock('@/lib/db', () => ({
  db: {
    transaction: vi.fn((work: (transaction: typeof tx) => unknown) => work(tx)),
    update: () => tx.update(),
  },
}));

import { fulfillPromptPayIntent } from '@/lib/commerce/promptpay-fulfillment';

const payment = {
  id: 'payment-1',
  userId: 'student-1',
  courseId: 'course-archived',
  bundleId: null,
  amount: '990.00',
  currency: 'THB',
  method: 'promptpay',
  status: 'verifying',
  stripePaymentId: null,
  slipUrl: null,
  promptpayTransRef: null,
  itemTitle: 'Archived Course',
  retryCount: 0,
  lastRetryAt: null,
  createdAt: new Date(),
};

describe('PromptPay fulfillment after course retirement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectQueue.length = 0;
    inserted.length = 0;
    updates.length = 0;
  });

  it('fulfills a previously accepted intent without rechecking publication status', async () => {
    selectQueue.push(
      [payment],
      [{ title: 'Archived Course', slug: 'archived-course', status: 'archived' }],
    );

    const result = await fulfillPromptPayIntent({
      paymentId: 'payment-1',
      userId: 'student-1',
      promptpayTransRef: 'provider-ref-1',
    });

    expect(result.status).toBe('fulfilled');
    expect(updates).toContainEqual(expect.objectContaining({
      status: 'completed',
      promptpayTransRef: 'provider-ref-1',
    }));
    expect(inserted).toContainEqual(expect.objectContaining({
      userId: 'student-1',
      courseId: 'course-archived',
    }));
    expect(inserted.some((row) => (row as { eventName?: string }).eventName)).toBe(false);
  });

  it('returns an idempotent result for an already-completed owner retry', async () => {
    selectQueue.push([{ ...payment, status: 'completed', promptpayTransRef: 'provider-ref-1' }]);

    const result = await fulfillPromptPayIntent({
      paymentId: 'payment-1',
      userId: 'student-1',
      promptpayTransRef: 'provider-ref-1',
    });

    expect(result.status).toBe('already_fulfilled');
    // Saving the reference only touches a locked payment (checked on a real database); nothing sets a status here.
    expect(updates).toEqual([{ promptpayTransRef: 'provider-ref-1' }]);
    expect(inserted).toHaveLength(0);
  });

});
