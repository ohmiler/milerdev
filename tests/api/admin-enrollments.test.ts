import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  logAudit: vi.fn(),
  logError: vi.fn(),
  grantCourseAccessByAdmin: vi.fn(),
  select: vi.fn(),
  selectResults: [] as unknown[][],
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/learning/enrollment-access', () => ({
  grantCourseAccessByAdmin: mocks.grantCourseAccessByAdmin,
}));
vi.mock('@/lib/db', () => ({
  db: {
    select: (...args: unknown[]) => {
      mocks.select(...args);
      const next = mocks.selectResults.shift() ?? [];
      return {
        from: () => ({
          where: () => ({
            limit: async () => next,
          }),
        }),
      };
    },
  },
}));

import { POST } from '@/app/api/admin/enrollments/route';

const adminSession = { session: { user: { id: 'admin-1', role: 'admin' } } };

function makeRequest(body: unknown) {
  return new Request('http://localhost/api/admin/enrollments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/admin/enrollments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults = [[{ id: 'user-1' }], [{ id: 'course-1' }]];
    mocks.requireAdmin.mockResolvedValue(adminSession);
    mocks.grantCourseAccessByAdmin.mockResolvedValue({
      status: 'created',
      enrollmentId: 'enr-1',
    });
  });

  it('rejects non-admin callers before parsing or querying', async () => {
    const { NextResponse } = await import('next/server');
    mocks.requireAdmin.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));

    const response = await POST(makeRequest({ userId: 'user-1', courseId: 'course-1' }));

    expect(response.status).toBe(401);
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.grantCourseAccessByAdmin).not.toHaveBeenCalled();
  });

  it('returns 400 on malformed JSON without touching the database', async () => {
    const response = await POST(new Request('http://localhost/api/admin/enrollments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'กรุณาระบุผู้ใช้และคอร์ส' });
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.grantCourseAccessByAdmin).not.toHaveBeenCalled();
  });

  it.each([
    null,
    [],
    {},
    { userId: 'user-1' },
    { courseId: 'course-1' },
    { userId: '', courseId: 'course-1' },
    { userId: '   ', courseId: 'course-1' },
    { userId: 'user-1', courseId: '   ' },
    { userId: 123, courseId: 'course-1' },
    { userId: 'user-1', courseId: true },
    { userId: 'user-1', courseId: 'course-1', role: 'admin' },
  ])('rejects invalid payload %j with 400 before querying', async (body) => {
    const response = await POST(makeRequest(body));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'กรุณาระบุผู้ใช้และคอร์ส' });
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.grantCourseAccessByAdmin).not.toHaveBeenCalled();
  });

  it('trims valid IDs, creates enrollment, and records an audit entry', async () => {
    const response = await POST(makeRequest({ userId: '  user-1  ', courseId: '  course-1  ' }));

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      message: 'เพิ่มการลงทะเบียนสำเร็จ',
      enrollmentId: 'enr-1',
    });
    expect(mocks.grantCourseAccessByAdmin).toHaveBeenCalledWith('user-1', 'course-1');
    expect(mocks.logAudit).toHaveBeenCalledWith({
      userId: 'admin-1',
      action: 'create',
      entityType: 'enrollment',
      entityId: 'enr-1',
      newValue: 'user: user-1, course: course-1',
    });
  });

  it('returns 200 and audits restoration when re-granting a revoked enrollment', async () => {
    mocks.grantCourseAccessByAdmin.mockResolvedValue({
      status: 'restored',
      enrollmentId: 'enr-restored',
    });

    const response = await POST(makeRequest({ userId: 'user-1', courseId: 'course-1' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      message: 'คืนสิทธิ์เรียนสำเร็จ',
      enrollmentId: 'enr-restored',
      restored: true,
    });
    expect(mocks.logAudit).toHaveBeenCalledWith({
      userId: 'admin-1',
      action: 'update',
      entityType: 'enrollment',
      entityId: 'enr-restored',
      newValue: 'restored access: user: user-1, course: course-1',
    });
  });

  it('returns 400 when user is already actively enrolled', async () => {
    mocks.grantCourseAccessByAdmin.mockResolvedValue({ status: 'already_active' });

    const response = await POST(makeRequest({ userId: 'user-1', courseId: 'course-1' }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'ผู้ใช้ลงทะเบียนคอร์สนี้แล้ว' });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it('returns 404 when the user or course does not exist', async () => {
    mocks.selectResults = [[], [{ id: 'course-1' }]];
    const missingUser = await POST(makeRequest({ userId: 'missing', courseId: 'course-1' }));
    expect(missingUser.status).toBe(404);
    expect(await missingUser.json()).toEqual({ error: 'ไม่พบผู้ใช้' });

    mocks.selectResults = [[{ id: 'user-1' }], []];
    const missingCourse = await POST(makeRequest({ userId: 'user-1', courseId: 'missing' }));
    expect(missingCourse.status).toBe(404);
    expect(await missingCourse.json()).toEqual({ error: 'ไม่พบคอร์ส' });
    expect(mocks.grantCourseAccessByAdmin).not.toHaveBeenCalled();
  });
});
