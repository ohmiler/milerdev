import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  selectCount: 0,
  selectShouldReject: false,
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const select = () => {
    mocks.selectCount += 1;
    const chain: Record<string, unknown> = {};
    for (const method of ['from', 'leftJoin', 'where', 'groupBy', 'orderBy', 'limit']) {
      chain[method] = () => chain;
    }
    chain.then = (resolve: (rows: unknown[]) => unknown, reject?: (err: unknown) => unknown) => {
      if (mocks.selectShouldReject) {
        const err = new Error('database unavailable');
        return reject ? reject(err) : Promise.reject(err);
      }
      return resolve(mocks.selectResults.shift() ?? []);
    };
    return chain;
  };
  return { db: { select } };
});

import { GET } from '@/app/api/admin/reports/route';

describe('GET /api/admin/reports', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.selectCount = 0;
    mocks.selectShouldReject = false;
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'admin' } } });
  });

  it('returns the auth error response without querying the database when unauthorized', async () => {
    mocks.requireAdmin.mockResolvedValueOnce(
      NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    );

    const response = await GET(new Request('http://localhost/api/admin/reports'));

    expect(response.status).toBe(401);
    expect(mocks.selectCount).toBe(0);
  });

  it('returns the exact consolidated report response shape with 11 queries', async () => {
    mocks.selectResults.push(
      // Batch 1: paymentSummary, userSummary, enrollmentSummary, totalCourses
      [{ total: '125000.00', count: 42, recentRevenue: '25000.00' }],
      [{ total: 120, admins: 2, instructors: 3, students: 115, recentNewUsers: 18 }],
      [{ total: 85, completed: 20, inProgress: 45, notStarted: 20, recentNewEnrollments: 12 }],
      [{ count: 6 }],
      // Batch 2: monthlyRevenue, monthlyEnrollments, monthlyUsers, paymentMethods
      [{ month: '2026-11', revenue: '25000.00', transactions: 10 }],
      [{ month: '2026-11', count: 12 }],
      [{ month: '2026-11', count: 18 }],
      [
        { method: 'promptpay', count: 30, revenue: '90000.00' },
        { method: 'stripe', count: 12, revenue: '35000.00' },
      ],
      // Batch 3: coursePerformance, revenueByCourse, revenueByBundle
      [{ courseId: 'c-1', courseTitle: 'HTML CSS', coursePrice: '1990.00', enrollmentCount: 40, completedCount: 15, avgProgress: 68.5 }],
      [{ courseId: 'c-1', courseTitle: 'HTML CSS', revenue: '75000.00', transactions: 30 }],
      [{ bundleId: 'b-1', bundleTitle: 'Full Stack Bundle', revenue: '50000.00', transactions: 12 }],
    );

    const response = await GET(new Request('http://localhost/api/admin/reports?period=6'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.selectCount).toBe(11);
    expect(body).toEqual({
      overview: {
        totalRevenue: '125000.00',
        totalTransactions: 42,
        totalUsers: 120,
        totalEnrollments: 85,
        totalCourses: 6,
      },
      recentStats: {
        newUsers: 18,
        newEnrollments: 12,
        revenue: '25000.00',
      },
      monthlyRevenue: [{ month: '2026-11', revenue: '25000.00', transactions: 10 }],
      monthlyEnrollments: [{ month: '2026-11', count: 12 }],
      monthlyUsers: [{ month: '2026-11', count: 18 }],
      coursePerformance: [
        { courseId: 'c-1', courseTitle: 'HTML CSS', coursePrice: '1990.00', enrollmentCount: 40, completedCount: 15, avgProgress: 68.5 },
      ],
      revenueByCourse: [{ courseId: 'c-1', courseTitle: 'HTML CSS', revenue: '75000.00', transactions: 30 }],
      revenueByBundle: [{ bundleId: 'b-1', bundleTitle: 'Full Stack Bundle', revenue: '50000.00', transactions: 12 }],
      userStats: { total: 120, admins: 2, instructors: 3, students: 115 },
      completionStats: { total: 85, completed: 20, inProgress: 45, notStarted: 20 },
      paymentMethods: [
        { method: 'promptpay', count: 30, revenue: '90000.00' },
        { method: 'stripe', count: 12, revenue: '35000.00' },
      ],
    });
  });

  it('falls back to zeroes when aggregate queries return empty arrays', async () => {
    const response = await GET(new Request('http://localhost/api/admin/reports?period=invalid'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.overview).toEqual({
      totalRevenue: 0,
      totalTransactions: 0,
      totalUsers: 0,
      totalEnrollments: 0,
      totalCourses: 0,
    });
    expect(body.recentStats).toEqual({
      newUsers: 0,
      newEnrollments: 0,
      revenue: 0,
    });
    expect(body.userStats).toEqual({ total: 0, admins: 0, instructors: 0, students: 0 });
    expect(body.completionStats).toEqual({ total: 0, completed: 0, inProgress: 0, notStarted: 0 });
  });

  it('logs and returns 500 when a database query fails', async () => {
    mocks.selectShouldReject = true;

    const response = await GET(new Request('http://localhost/api/admin/reports'));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).toBe('เกิดข้อผิดพลาดในการดึงข้อมูล');
    expect(mocks.logError).toHaveBeenCalledWith(expect.any(Error), { action: 'admin.reports.fetch_failed' });
  });
});
