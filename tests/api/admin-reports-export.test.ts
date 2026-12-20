import { beforeEach, describe, expect, it, vi } from 'vitest';

type QueryCall = {
  limitArg?: number;
  offsetArg?: number;
};

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  logAudit: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  queryCalls: [] as QueryCall[],
  shouldThrow: false,
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const select = () => {
    const record: QueryCall = {};
    mocks.queryCalls.push(record);

    const chain: Record<string, unknown> = {
      from: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      groupBy: () => chain,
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
          const err = new Error('DB export failure');
          return reject ? reject(err) : Promise.reject(err);
        }
        return resolve(mocks.selectResults.shift() ?? []);
      },
    };

    return chain;
  };

  return { db: { select } };
});

import { GET } from '@/app/api/admin/reports/export/route';

const adminSession = { user: { id: 'admin-1', role: 'admin' } };
const studentSession = { user: { id: 'student-1', role: 'student' } };

describe('GET /api/admin/reports/export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.queryCalls.length = 0;
    mocks.shouldThrow = false;
    mocks.auth.mockResolvedValue(adminSession);
  });

  it('returns 401 when unauthenticated and 403 for non-admin without querying DB', async () => {
    mocks.auth.mockResolvedValueOnce(null);
    const unauthRes = await GET(new Request('http://localhost/api/admin/reports/export'));
    expect(unauthRes.status).toBe(401);
    expect(mocks.queryCalls).toHaveLength(0);

    mocks.auth.mockResolvedValueOnce(studentSession);
    const forbiddenRes = await GET(new Request('http://localhost/api/admin/reports/export'));
    expect(forbiddenRes.status).toBe(403);
    expect(mocks.queryCalls).toHaveLength(0);
  });

  it('returns 400 for an unsupported export type', async () => {
    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=unknown'));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ error: 'Invalid export type' });
    expect(mocks.queryCalls).toHaveLength(0);
  });

  it('exports payments CSV by default with UTF-8 BOM and spreadsheet formula protection', async () => {
    const createdAt = new Date('2026-02-01T12:00:00.000Z');
    mocks.selectResults.push([
      {
        id: 'pay-1',
        amount: '1500.00',
        status: 'completed',
        method: 'promptpay',
        createdAt,
        userName: '=CMD()',
        userEmail: 'user@example.com',
        courseTitle: 'Course, "Special"',
      },
    ]);

    const res = await GET(new Request('http://localhost/api/admin/reports/export'));
    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder('utf-8').decode(bytes);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.headers.get('Vary')).toBe('Cookie');
    expect(res.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="payments-report-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(text).toContain('ID,จำนวนเงิน,สถานะ,วิธีชำระ,วันที่,ชื่อผู้ใช้,อีเมล,คอร์ส\n');
    expect(text).toContain(
      `pay-1,1500.00,completed,promptpay,${createdAt.toISOString()},'=CMD(),user@example.com,"Course, ""Special"""\n`,
    );
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'admin-1',
      action: 'create',
      entityType: 'reports_export',
    }));
  });

  it('exports bundle title (and falls back to itemTitle) with formula neutralization in payments CSV', async () => {
    const createdAt = new Date('2026-02-02T12:00:00.000Z');
    mocks.selectResults.push([
      {
        id: 'pay-bundle-1',
        amount: '2990.00',
        status: 'completed',
        method: 'stripe',
        createdAt,
        userName: 'Alice',
        userEmail: 'alice@example.com',
        courseTitle: null,
        bundleTitle: '=SUM(A1) Bundle',
        itemTitle: 'Snapshot Bundle',
      },
      {
        id: 'pay-deleted-1',
        amount: '990.00',
        status: 'completed',
        method: 'promptpay',
        createdAt,
        userName: 'Bob',
        userEmail: 'bob@example.com',
        courseTitle: null,
        bundleTitle: null,
        itemTitle: 'Archived Course Snapshot',
      },
    ]);

    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=payments'));
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(text).toContain(
      `pay-bundle-1,2990.00,completed,stripe,${createdAt.toISOString()},Alice,alice@example.com,'=SUM(A1) Bundle\n`,
    );
    expect(text).toContain(
      `pay-deleted-1,990.00,completed,promptpay,${createdAt.toISOString()},Bob,bob@example.com,Archived Course Snapshot\n`,
    );
  });

  it('streams multiple batches when a full batch of 250 rows is returned', async () => {
    const createdAt = new Date('2026-02-01T12:00:00.000Z');
    const firstBatch = Array.from({ length: 250 }, (_, index) => ({
      id: `pay-${index + 1}`,
      amount: '100.00',
      status: 'completed',
      method: 'stripe',
      createdAt,
      userName: `User ${index + 1}`,
      userEmail: `u${index + 1}@example.com`,
      courseTitle: 'Course A',
    }));
    const secondBatch = [
      {
        id: 'pay-251',
        amount: '200.00',
        status: 'completed',
        method: 'stripe',
        createdAt,
        userName: 'User 251',
        userEmail: 'u251@example.com',
        courseTitle: 'Course B',
      },
    ];
    mocks.selectResults.push(firstBatch, secondBatch);

    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=payments&period=99'));
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(mocks.queryCalls).toHaveLength(2);
    expect(mocks.queryCalls[0]).toEqual({ limitArg: 250, offsetArg: 0 });
    expect(mocks.queryCalls[1]).toEqual({ limitArg: 250, offsetArg: 250 });
    expect(text).toContain('pay-1,');
    expect(text).toContain('pay-251,');
  });

  it('exports enrollments CSV with progress fallback and optional dates', async () => {
    const enrolledAt = new Date('2026-02-10T08:00:00.000Z');
    mocks.selectResults.push([
      {
        id: 'enr-1',
        enrolledAt,
        progressPercent: null,
        completedAt: null,
        revokedAt: null,
        userName: 'Alice',
        userEmail: 'alice@example.com',
        courseTitle: 'Next.js',
      },
    ]);

    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=enrollments&period=6'));
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="enrollments-report-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(text).toContain('ID,วันที่ลงทะเบียน,ความคืบหน้า(%),วันที่เรียนจบ,ชื่อผู้ใช้,อีเมล,คอร์ส,วันที่ถอนสิทธิ์\n');
    expect(text).toContain(`enr-1,${enrolledAt.toISOString()},0,,Alice,alice@example.com,Next.js,\n`);
  });

  it('exports users CSV with aggregated enrollment counts', async () => {
    const createdAt = new Date('2026-01-05T00:00:00.000Z');
    mocks.selectResults.push(
      [{ userId: 'u-1', enrollmentCount: 3 }],
      [
        { id: 'u-1', name: 'Bob', email: 'bob@example.com', role: 'student', createdAt },
        { id: 'u-2', name: 'Admin', email: 'admin@example.com', role: 'admin', createdAt },
      ],
    );

    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=users'));
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="users-report-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(text).toContain(`u-1,Bob,bob@example.com,student,${createdAt.toISOString()},3\n`);
    expect(text).toContain(`u-2,Admin,admin@example.com,admin,${createdAt.toISOString()},0\n`);
  });

  it('exports courses CSV with enrollment counts and revenue totals', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    mocks.selectResults.push(
      [{ courseId: 'c-1', enrollmentCount: 12 }],
      [{ courseId: 'c-1', revenue: 23880 }],
      [
        { id: 'c-1', title: 'React Pro', price: '1990.00', status: 'published', createdAt },
        { id: 'c-2', title: 'Draft Course', price: '0.00', status: 'draft', createdAt },
      ],
    );

    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=courses'));
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="courses-report-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(text).toContain(`c-1,React Pro,1990.00,published,${createdAt.toISOString()},12,23880\n`);
    expect(text).toContain(`c-2,Draft Course,0.00,draft,${createdAt.toISOString()},0,0\n`);
  });

  it('exports revenue-monthly CSV', async () => {
    mocks.selectResults.push([
      { month: '2026-01', revenue: 15000, transactions: 8 },
      { month: '2026-02', revenue: 22000, transactions: 11 },
    ]);

    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=revenue-monthly&period=invalid'));
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="monthly-revenue-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(text).toContain('เดือน,รายได้,จำนวนรายการ\n');
    expect(text).toContain('2026-01,15000,8\n');
    expect(text).toContain('2026-02,22000,11\n');
  });

  it('logs error and returns 500 when pre-stream query fails', async () => {
    mocks.shouldThrow = true;

    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=users'));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body).toEqual({ error: 'เกิดข้อผิดพลาดในการส่งออกข้อมูล' });
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'admin.reports.export.export_failed' },
    );
  });

  it('logs structured error and errors the stream cleanly when a mid-stream batch query fails', async () => {
    mocks.shouldThrow = true;

    const res = await GET(new Request('http://localhost/api/admin/reports/export?type=payments'));
    expect(res.status).toBe(200);
    await expect(res.text()).rejects.toThrow('DB export failure');
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'admin.reports.export.stream_failed' },
    );
  });
});
