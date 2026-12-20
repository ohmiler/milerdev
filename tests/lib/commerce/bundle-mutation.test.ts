import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SQL } from 'drizzle-orm';

const state = vi.hoisted(() => ({
  selectQueue: [] as unknown[][],
  batchCalls: [] as unknown[][],
  batchAffectedRows: 1,
  insertedSelects: [] as SQL[],
  updateSets: [] as unknown[],
  deleteCalled: 0,
  queryChains: [] as Array<Record<string, ReturnType<typeof vi.fn>>>,
}));

function queryChain(result: unknown[]) {
  const chain = Promise.resolve(result) as unknown as Record<string, ReturnType<typeof vi.fn>>;
  for (const method of ['from', 'where', 'orderBy', 'limit']) {
    chain[method] = vi.fn(() => chain);
  }
  state.queryChains.push(chain);
  return chain;
}

function flattenSqlValues(node: unknown, out: unknown[] = []): unknown[] {
  if (!node || typeof node !== 'object') return out;
  const chunks = (node as { queryChunks?: unknown[] }).queryChunks;
  if (!Array.isArray(chunks)) return out;
  for (const chunk of chunks) {
    if (chunk && typeof chunk === 'object' && 'queryChunks' in chunk) {
      flattenSqlValues(chunk, out);
    } else if (chunk && typeof chunk === 'object' && 'value' in chunk) {
      // StringChunk — skip literal SQL text
    } else {
      out.push(chunk);
    }
  }
  return out;
}

vi.mock('@/lib/db', () => ({
  db: {
    select: vi.fn(() => queryChain(state.selectQueue.shift() ?? [])),
    insert: vi.fn(() => ({
      select: vi.fn((query: SQL) => {
        state.insertedSelects.push(query);
        return Promise.resolve({ meta: { changes: state.batchAffectedRows } });
      }),
    })),
    update: vi.fn(() => ({
      set: vi.fn((values: unknown) => {
        state.updateSets.push(values);
        return {
          where: vi.fn(() => Promise.resolve({ meta: { changes: state.batchAffectedRows } })),
        };
      }),
    })),
    delete: vi.fn(() => ({
      where: vi.fn(() => {
        state.deleteCalled += 1;
        return Promise.resolve({ meta: { changes: 1 } });
      }),
    })),
    batch: vi.fn(async (statements: Promise<unknown>[]) => {
      state.batchCalls.push(statements);
      return Promise.all(statements);
    }),
  },
}));

import {
  BundleMutationError,
  createBundleWithIntegrity,
  updateBundleWithIntegrity,
} from '@/lib/commerce/bundle-mutation';

const input = {
  title: 'Bundle',
  slug: 'bundle',
  description: null,
  thumbnailUrl: null,
  price: '1990.00',
  status: 'published' as const,
  courseIds: ['course-b', 'course-a'],
};

describe('Admin Bundle mutation atomic D1 batch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.selectQueue.length = 0;
    state.batchCalls.length = 0;
    state.batchAffectedRows = 1;
    state.insertedSelects.length = 0;
    state.updateSets.length = 0;
    state.deleteCalled = 0;
    state.queryChains.length = 0;
  });

  it('validates active Admin and all child courses, then commits bundle, per-course memberships in display order, and audit in one batch', async () => {
    state.selectQueue.push(
      [{ id: 'admin-1' }],
      [
        { id: 'course-a', status: 'published' },
        { id: 'course-b', status: 'published' },
      ],
    );

    await createBundleWithIntegrity({
      actorId: 'admin-1',
      bundleId: 'bundle-1',
      input,
      auditContext: { ipAddress: null, userAgent: null },
    });

    expect(state.queryChains[1]?.orderBy).toHaveBeenCalledTimes(1);
    expect(state.batchCalls).toHaveLength(1);
    // 1 bundle insert + 2 per-course membership inserts + 1 audit log insert
    expect(state.batchCalls[0]).toHaveLength(4);
    expect(state.insertedSelects).toHaveLength(4);

    // Membership inserts preserve display order: course-b (0) then course-a (1)
    const firstMembershipParams = flattenSqlValues(state.insertedSelects[1]);
    const secondMembershipParams = flattenSqlValues(state.insertedSelects[2]);
    expect(firstMembershipParams).toContain('course-b');
    expect(firstMembershipParams).toContain(0);
    expect(secondMembershipParams).toContain('course-a');
    expect(secondMembershipParams).toContain(1);
  });

  it('rejects before any write when a child course is archived', async () => {
    state.selectQueue.push(
      [{ id: 'admin-1' }],
      [
        { id: 'course-a', status: 'published' },
        { id: 'course-b', status: 'archived' },
      ],
    );

    await expect(createBundleWithIntegrity({
      actorId: 'admin-1',
      bundleId: 'bundle-1',
      input,
      auditContext: { ipAddress: null, userAgent: null },
    })).rejects.toEqual(expect.objectContaining<Partial<BundleMutationError>>({
      code: 'BUNDLE_CHILD_NOT_PUBLISHED',
      blockingCourseIds: ['course-b'],
    }));
    expect(state.batchCalls).toHaveLength(0);
  });

  it('rejects a stale or deactivated Admin before any write', async () => {
    state.selectQueue.push([]);
    await expect(createBundleWithIntegrity({
      actorId: 'admin-1',
      bundleId: 'bundle-1',
      input,
      auditContext: { ipAddress: null, userAgent: null },
    })).rejects.toEqual(expect.objectContaining({ code: 'ACTOR_FORBIDDEN' }));
    expect(state.batchCalls).toHaveLength(0);
  });

  it('updates bundle, replaces memberships per-row, and inserts audit inside one atomic batch (including 26+ courses)', async () => {
    const courseIds = Array.from({ length: 28 }, (_, index) => `course-${String(index).padStart(2, '0')}`);
    state.selectQueue.push(
      [{ id: 'admin-1' }],
      courseIds.map((id) => ({ id, status: 'published' })),
      [{ id: 'bundle-1', status: 'draft' }],
    );

    await updateBundleWithIntegrity({
      actorId: 'admin-1',
      bundleId: 'bundle-1',
      input: { ...input, courseIds },
      auditContext: { ipAddress: '203.0.113.10', userAgent: 'Vitest/1.0' },
    });

    expect(state.batchCalls).toHaveLength(1);
    // 1 bundle update + 1 bundle_courses delete + 28 per-course inserts + 1 audit insert = 31 statements
    expect(state.batchCalls[0]).toHaveLength(31);
    expect(state.deleteCalled).toBe(1);
    expect(state.updateSets).toHaveLength(1);
  });

  it('re-checks and reports ACTOR_FORBIDDEN when the guarded batch update matches 0 rows due to concurrent admin deactivation', async () => {
    state.batchAffectedRows = 0;
    state.selectQueue.push(
      [{ id: 'admin-1' }],
      [
        { id: 'course-a', status: 'published' },
        { id: 'course-b', status: 'published' },
      ],
      [{ id: 'bundle-1', status: 'published' }],
      // Re-read after batch returns 0 affected rows: admin is now deactivated.
      [],
    );

    await expect(updateBundleWithIntegrity({
      actorId: 'admin-1',
      bundleId: 'bundle-1',
      input,
      auditContext: { ipAddress: null, userAgent: null },
    })).rejects.toEqual(expect.objectContaining({ code: 'ACTOR_FORBIDDEN' }));
  });
});
