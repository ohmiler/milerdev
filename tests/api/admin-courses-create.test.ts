import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  selectLimit: vi.fn(),
  insertValuesCalls: [] as Array<{ table: unknown; values: unknown }>,
  batchCalls: [] as Array<unknown[]>,
}));

vi.mock('@/lib/auth/helpers', () => ({
  requireAdmin: mocks.requireAdmin,
}));

vi.mock('@/lib/auditLog', () => ({
  logAudit: vi.fn(),
}));

vi.mock('@/lib/courses/revalidate', () => ({
  revalidateCoursePages: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: mocks.selectLimit,
        })),
      })),
    })),
    insert: vi.fn((table: unknown) => ({
      values: vi.fn((values: unknown) => {
        const stmt = { table, values };
        mocks.insertValuesCalls.push(stmt);
        return Promise.resolve(stmt);
      }),
    })),
    batch: vi.fn(async (statements: unknown[]) => {
      mocks.batchCalls.push(statements);
      return statements;
    }),
  },
}));

import { POST } from '@/app/api/admin/courses/route';

describe('POST /api/admin/courses D1 batching and tagIds deduplication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.insertValuesCalls.length = 0;
    mocks.batchCalls.length = 0;
    mocks.requireAdmin.mockResolvedValue({
      session: { user: { id: 'admin-1', role: 'admin' } },
      error: null,
    });
    mocks.selectLimit.mockResolvedValue([]);
  });

  it('deduplicates tagIds, chunks course_tags inserts under D1 100-param limit, and executes atomically via db.batch', async () => {
    const rawTagIds = [
      ...Array.from({ length: 45 }, (_, i) => `tag-${i + 1}`),
      'tag-1',
      'tag-2',
      'tag-45',
    ];

    const res = await POST(new Request('http://localhost:3000/api/admin/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Large Tag Course',
        slug: 'large-tag-course',
        price: '990.00',
        status: 'draft',
        tagIds: rawTagIds,
      }),
    }));

    expect(res.status).toBe(201);
    // 1 course insert + 2 tag chunks (30 + 15 = 45 unique tags) in a single atomic batch.
    expect(mocks.batchCalls).toHaveLength(1);
    expect(mocks.batchCalls[0]).toHaveLength(3);

    const tagInsertCalls = mocks.insertValuesCalls.slice(1);
    expect(tagInsertCalls).toHaveLength(2);
    const chunk1 = tagInsertCalls[0].values as Array<{ tagId: string }>;
    const chunk2 = tagInsertCalls[1].values as Array<{ tagId: string }>;
    expect(chunk1).toHaveLength(30); // 30 * 3 cols = 90 bound params (< 100 D1 cap)
    expect(chunk2).toHaveLength(15); // 15 * 3 cols = 45 bound params
    expect(new Set([...chunk1, ...chunk2].map((row) => row.tagId)).size).toBe(45);
  });
});
