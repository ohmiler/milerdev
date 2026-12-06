import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  logAudit: vi.fn(),
  logError: vi.fn(),
  grantCourseAccessByAdmin: vi.fn(),
  selectResults: [] as unknown[][],
  updates: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/learning/enrollment-access', () => ({
  grantCourseAccessByAdmin: mocks.grantCourseAccessByAdmin,
}));
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => mocks.selectResults.shift() ?? [],
        }),
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          mocks.updates.push(values);
        },
      }),
    }),
  },
}));

import { PUT } from '@/app/api/admin/enrollments/[id]/route';
import { POST } from '@/app/api/admin/users/[id]/enrollments/route';

const adminSession = { session: { user: { id: 'admin-1', role: 'admin' } } };

describe('admin enrollment Zod validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults = [];
    mocks.updates = [];
    mocks.requireAdmin.mockResolvedValue(adminSession);
    mocks.grantCourseAccessByAdmin.mockResolvedValue({ status: 'created', enrollmentId: 'enr-1' });
  });

  describe('PUT /api/admin/enrollments/[id]', () => {
    const put = (body: unknown) => PUT(
      new Request('http://localhost/api/admin/enrollments/enr-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: 'enr-1' }) },
    );

    it.each([
      '{bad-json',
      {},
      { progressPercent: -1 },
      { progressPercent: 101 },
      { progressPercent: 50.5 },
      { progressPercent: '50' },
      { completedAt: 'not-a-date' },
      { completedAt: '2026-08-01' },
      { progressPercent: 50, extra: true },
    ])('rejects invalid payload %j with 400 before touching DB', async (payload) => {
      const res = await put(payload);

      expect(res.status).toBe(400);
      expect(mocks.updates).toEqual([]);
      expect(mocks.logAudit).not.toHaveBeenCalled();
    });

    it('updates bounded progressPercent and valid ISO completedAt', async () => {
      mocks.selectResults = [[{ id: 'enr-1', progressPercent: 20, completedAt: null }]];

      const res = await put({ progressPercent: 100, completedAt: '2026-08-01T10:00:00.000Z' });

      expect(res.status).toBe(200);
      expect(mocks.updates).toEqual([{
        progressPercent: 100,
        completedAt: new Date('2026-08-01T10:00:00.000Z'),
      }]);
      expect(mocks.logAudit).toHaveBeenCalledTimes(1);
    });
  });

  describe('POST /api/admin/users/[id]/enrollments', () => {
    const post = (body: unknown) => POST(
      new Request('http://localhost/api/admin/users/user-1/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: 'user-1' }) },
    );

    it.each([
      '{bad-json',
      {},
      { courseId: '' },
      { courseId: '   ' },
      { courseId: 123 },
      { courseId: 'c'.repeat(37) },
      { courseId: 'course-1', role: 'admin' },
    ])('rejects invalid payload %j with 400', async (payload) => {
      const res = await post(payload);

      expect(res.status).toBe(400);
      expect(mocks.grantCourseAccessByAdmin).not.toHaveBeenCalled();
    });

    it('trims valid courseId and grants access', async () => {
      mocks.selectResults = [[{ id: 'user-1' }], [{ id: 'course-1', title: 'Course 1' }]];

      const res = await post({ courseId: '  course-1  ' });

      expect(res.status).toBe(200);
      expect(mocks.grantCourseAccessByAdmin).toHaveBeenCalledWith('user-1', 'course-1');
    });
  });
});
