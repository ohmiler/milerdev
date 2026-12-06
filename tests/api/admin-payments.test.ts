import { beforeEach, describe, expect, it, vi } from 'vitest';

type QueryCall = {
  leftJoinCalls: number;
  whereArg: unknown;
  limitArg?: number;
  offsetArg?: number;
};

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  queryCalls: [] as QueryCall[],
  shouldThrow: false,
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const select = () => {
    const record: QueryCall = { leftJoinCalls: 0, whereArg: undefined };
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
      then: (
        resolve: (rows: unknown[]) => unknown,
        reject?: (err: unknown) => unknown,
      ) => {
        if (mocks.shouldThrow) {
          const err = new Error('DB connection lost');
          return reject ? reject(err) : Promise.reject(err);
        }
        return resolve(mocks.selectResults.shift() ?? []);
      },
    };

    return chain;
  };

  return { db: { select } };
});

import { GET } from '@/app/api/admin/payments/route';

const adminSession = { user: { id: 'admin-1', role: 'admin' } };
const studentSession = { user: { id: 'student-1', role: 'student' } };

describe('GET /api/admin/payments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.queryCalls.length = 0;
    mocks.shouldThrow = false;
    mocks.auth.mockResolvedValue(adminSession);
  });

  it('returns 401 when unauthenticated and 403 for non-admin without querying DB', async () => {
    mocks.auth.mockResolvedValueOnce(null);
    const unauthRes = await GET(new Request('http://localhost/api/admin/payments'));
    expect(unauthRes.status).toBe(401);
    expect(mocks.queryCalls).toHaveLength(0);

    mocks.auth.mockResolvedValueOnce(studentSession);
    const forbiddenRes = await GET(new Request('http://localhost/api/admin/payments'));
    expect(forbiddenRes.status).toBe(403);
    expect(mocks.queryCalls).toHaveLength(0);
  });

  it('returns paginated payments and stats with default parameters and no where clause', async () => {
    const samplePayment = {
      id: 'pay-1',
      amount: '1990.00',
      currency: 'THB',
      method: 'promptpay',
      status: 'completed',
      stripePaymentId: null,
      slipUrl: 'https://cdn.example.com/slip.jpg',
      createdAt: '2026-01-15T10:00:00.000Z',
      userId: 'user-1',
      courseId: 'course-1',
      bundleId: null,
      itemTitle: 'TypeScript Mastery',
      userName: 'Somchai',
      userEmail: 'somchai@example.com',
      courseTitle: 'TypeScript Mastery',
      bundleTitle: null,
    };

    mocks.selectResults.push(
      [samplePayment],
      [{ count: 1 }],
      [{ total: 6, pending: 1, verifying: 1, completed: 3, failed: 1, refunded: 0, totalRevenue: 5970 }],
    );

    const res = await GET(new Request('http://localhost/api/admin/payments'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      payments: [samplePayment],
      pagination: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      },
      stats: {
        total: 6,
        pending: 1,
        verifying: 1,
        completed: 3,
        failed: 1,
        refunded: 0,
        totalRevenue: 5970,
      },
    });

    expect(mocks.queryCalls).toHaveLength(3);
    expect(mocks.queryCalls[0].leftJoinCalls).toBe(3);
    expect(mocks.queryCalls[0].whereArg).toBeUndefined();
    expect(mocks.queryCalls[0].limitArg).toBe(20);
    expect(mocks.queryCalls[0].offsetArg).toBe(0);
    expect(mocks.queryCalls[1].leftJoinCalls).toBe(3);
    expect(mocks.queryCalls[1].whereArg).toBeUndefined();
  });

  it('applies status, method, userId, search filters and clamps pagination', async () => {
    mocks.selectResults.push([], [{ count: 250 }], []);

    const res = await GET(
      new Request(
        'http://localhost/api/admin/payments?status=completed&method=stripe&userId=user-9&search=react&page=3&limit=500',
      ),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.pagination).toEqual({
      page: 3,
      limit: 100,
      total: 250,
      totalPages: 3,
    });
    expect(body.stats).toEqual({
      total: 0,
      pending: 0,
      verifying: 0,
      completed: 0,
      failed: 0,
      refunded: 0,
      totalRevenue: 0,
    });

    expect(mocks.queryCalls[0].limitArg).toBe(100);
    expect(mocks.queryCalls[0].offsetArg).toBe(200);
    expect(mocks.queryCalls[0].whereArg).toBeDefined();
    expect(mocks.queryCalls[1].whereArg).toBeDefined();
  });

  it('ignores status=all and method=all and sanitizes invalid page/limit values', async () => {
    mocks.selectResults.push([], [{ count: 0 }], [{ total: 0 }]);

    const res = await GET(
      new Request(
        'http://localhost/api/admin/payments?status=all&method=all&page=-2&limit=not-a-number',
      ),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
    });
    expect(mocks.queryCalls[0].whereArg).toBeUndefined();
    expect(mocks.queryCalls[0].limitArg).toBe(20);
    expect(mocks.queryCalls[0].offsetArg).toBe(0);
  });

  it('logs error and returns 500 when database query fails', async () => {
    mocks.shouldThrow = true;

    const res = await GET(new Request('http://localhost/api/admin/payments'));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body).toEqual({ error: 'เกิดข้อผิดพลาด' });
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'admin.payments.fetch_failed' },
    );
  });
});
