import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type QueryCall = {
  kind: 'select' | 'selectDistinct';
  leftJoinCalls: number;
  whereArg: unknown;
  limitArg?: number;
  offsetArg?: number;
};

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  selectDistinctResults: [] as unknown[][],
  queryCalls: [] as QueryCall[],
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const makeSelectChain = (kind: 'select' | 'selectDistinct', queue: unknown[][]) => {
    const record: QueryCall = { kind, leftJoinCalls: 0, whereArg: undefined };
    mocks.queryCalls.push(record);

    const chain: Record<string, unknown> = {
      from: () => chain,
      leftJoin: () => {
        record.leftJoinCalls += 1;
        return chain;
      },
      where: (arg: unknown) => {
        record.whereArg = arg;
        return chain;
      },
      orderBy: () => chain,
      limit: (n: number) => {
        record.limitArg = n;
        return chain;
      },
      offset: (n: number) => {
        record.offsetArg = n;
        return chain;
      },
      then: (resolve: (rows: unknown[]) => unknown) => resolve(queue.shift() ?? []),
    };

    return chain;
  };

  return {
    db: {
      select: () => makeSelectChain('select', mocks.selectResults),
      selectDistinct: () => makeSelectChain('selectDistinct', mocks.selectDistinctResults),
    },
  };
});

import { GET } from '@/app/api/admin/audit-logs/route';

describe('GET /api/admin/audit-logs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.selectDistinctResults.length = 0;
    mocks.queryCalls.length = 0;
    mocks.requireAdmin.mockResolvedValue({
      session: { user: { id: 'admin-1', role: 'admin' } },
    });
  });

  it('returns the auth error response when requireAdmin denies access', async () => {
    mocks.requireAdmin.mockResolvedValueOnce(
      NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    );

    const response = await GET(new Request('http://localhost/api/admin/audit-logs'));

    expect(response.status).toBe(403);
    expect(mocks.queryCalls).toHaveLength(0);
  });

  it('joins users on both logs and totalCount queries when searching', async () => {
    const sampleLog = {
      id: 'log-1',
      userId: 'user-1',
      action: 'update',
      entityType: 'course',
      entityId: 'course-1',
      oldValue: null,
      newValue: 'New Title',
      ipAddress: '127.0.0.1',
      createdAt: '2026-01-01T00:00:00.000Z',
      userName: 'Alice',
      userEmail: 'alice@example.com',
    };
    mocks.selectResults.push([sampleLog], [{ count: 1 }]);
    mocks.selectDistinctResults.push(
      [{ entityType: 'course' }, { entityType: 'lesson' }],
      [{ action: 'create' }, { action: 'update' }],
    );

    const response = await GET(
      new Request('http://localhost/api/admin/audit-logs?search=alice'),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      logs: [sampleLog],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
      filters: {
        entityTypes: ['course', 'lesson'],
        actions: ['create', 'update'],
      },
    });

    const selectCalls = mocks.queryCalls.filter((q) => q.kind === 'select');
    expect(selectCalls).toHaveLength(2);
    // Both the logs query and the count query must leftJoin users when search references users.*
    expect(selectCalls[0].leftJoinCalls).toBe(1);
    expect(selectCalls[1].leftJoinCalls).toBe(1);
    expect(selectCalls[0].whereArg).toBeDefined();
    expect(selectCalls[1].whereArg).toBeDefined();
  });

  it('applies pagination clamping and filter parameters', async () => {
    mocks.selectResults.push([], [{ count: '125' }]);
    mocks.selectDistinctResults.push([{ entityType: 'user' }], [{ action: 'delete' }]);

    const response = await GET(
      new Request(
        'http://localhost/api/admin/audit-logs?page=2&limit=500&entityType=user&action=delete&dateFrom=2026-01-01&dateTo=2026-12-31',
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.pagination).toEqual({
      page: 2,
      limit: 100,
      total: 125,
      totalPages: 2,
    });

    const logsQuery = mocks.queryCalls.find((q) => q.kind === 'select');
    expect(logsQuery?.limitArg).toBe(100);
    expect(logsQuery?.offsetArg).toBe(100);
    expect(logsQuery?.whereArg).toBeDefined();
  });

  it('omits where clause when no active filters are provided', async () => {
    mocks.selectResults.push([], [{ count: 0 }]);
    mocks.selectDistinctResults.push([], []);

    const response = await GET(
      new Request('http://localhost/api/admin/audit-logs?entityType=all&action=all&search=%20%20'),
    );

    expect(response.status).toBe(200);
    const selectCalls = mocks.queryCalls.filter((q) => q.kind === 'select');
    expect(selectCalls[0].whereArg).toBeUndefined();
    expect(selectCalls[1].whereArg).toBeUndefined();
  });
});
