import { describe, expect, it, vi } from 'vitest';

import { recordPaymentCourseGrants } from '@/lib/commerce/payment-grants';

describe('recordPaymentCourseGrants D1 chunking', () => {
  it('runs a single insert when <= 20 unique courses', async () => {
    const insertedChunks: Array<Array<{ paymentId: string; courseId: string }>> = [];
    const batchSpy = vi.fn();

    const executor = {
      insert: vi.fn(() => ({
        values: vi.fn((rows: Array<{ paymentId: string; courseId: string }>) => {
          insertedChunks.push(rows);
          return {
            onConflictDoNothing: vi.fn(() => Promise.resolve()),
          };
        }),
      })),
      batch: batchSpy,
    };

    await recordPaymentCourseGrants(
      executor as never,
      'pay-1',
      ['c-1', 'c-2', 'c-1'],
    );

    expect(insertedChunks).toEqual([[
      { paymentId: 'pay-1', courseId: 'c-1' },
      { paymentId: 'pay-1', courseId: 'c-2' },
    ]]);
    expect(batchSpy).not.toHaveBeenCalled();
  });

  it('deduplicates and chunks > 20 courses into atomic executor.batch statements under D1 100-param cap', async () => {
    const insertedChunks: Array<Array<{ paymentId: string; courseId: string }>> = [];
    const batchSpy = vi.fn(async (stmts: unknown[]) => stmts);

    const executor = {
      insert: vi.fn(() => ({
        values: vi.fn((rows: Array<{ paymentId: string; courseId: string }>) => {
          insertedChunks.push(rows);
          return {
            onConflictDoNothing: vi.fn(() => ({ rows })),
          };
        }),
      })),
      batch: batchSpy,
    };

    const courseIds = [
      ...Array.from({ length: 35 }, (_, i) => `course-${i + 1}`),
      'course-1',
      'course-35',
    ];

    await recordPaymentCourseGrants(executor as never, 'pay-large', courseIds);

    expect(batchSpy).toHaveBeenCalledTimes(1);
    expect(insertedChunks).toHaveLength(2);
    expect(insertedChunks[0]).toHaveLength(20); // 20 * 4 cols = 80 params (< 100 D1 cap)
    expect(insertedChunks[1]).toHaveLength(15); // 15 * 4 cols = 60 params
  });
});
