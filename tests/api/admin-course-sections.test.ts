import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  logAudit: vi.fn(),
  createCourseSection: vi.fn(),
  deleteCourseSection: vi.fn(),
  revalidateCoursePagesById: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  updatedValues: [] as unknown[],
  shouldThrowDb: false,
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/courses/course-structure-store', () => ({
  createCourseSection: mocks.createCourseSection,
  deleteCourseSection: mocks.deleteCourseSection,
}));
vi.mock('@/lib/courses/revalidate', () => ({
  revalidateCoursePagesById: mocks.revalidateCoursePagesById,
}));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const select = () => {
    const chain: Record<string, unknown> = {
      from: () => chain,
      where: () => chain,
      limit: () => chain,
      then: (
        resolve: (rows: unknown[]) => unknown,
        reject?: (err: unknown) => unknown,
      ) => {
        if (mocks.shouldThrowDb) {
          const err = new Error('DB section error');
          return reject ? reject(err) : Promise.reject(err);
        }
        return resolve(mocks.selectResults.shift() ?? []);
      },
    };
    return chain;
  };
  const update = () => ({
    set: (val: unknown) => {
      mocks.updatedValues.push(val);
      return {
        where: async () => {
          if (mocks.shouldThrowDb) throw new Error('DB update error');
        },
      };
    },
  });
  return { db: { select, update } };
});

import { POST as createSection } from '@/app/api/admin/courses/[id]/sections/route';
import {
  PATCH as renameSection,
  DELETE as deleteSection,
} from '@/app/api/admin/courses/[id]/sections/[sectionId]/route';

const adminSession = { user: { id: 'admin-1', role: 'admin' } };
const studentSession = { user: { id: 'student-1', role: 'student' } };
const courseParams = { params: Promise.resolve({ id: 'course-1' }) };
const sectionParams = { params: Promise.resolve({ id: 'course-1', sectionId: 'sec-1' }) };

function jsonReq(url: string, method: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('admin course sections auth (requireAdmin)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.updatedValues.length = 0;
    mocks.shouldThrowDb = false;
  });

  it('returns 401 when unauthenticated and 403 for non-admin across POST, PATCH, DELETE', async () => {
    const calls = [
      () =>
        createSection(
          jsonReq('http://localhost/api/admin/courses/course-1/sections', 'POST', { title: 'Module 1' }),
          courseParams,
        ),
      () =>
        renameSection(
          jsonReq('http://localhost/api/admin/courses/course-1/sections/sec-1', 'PATCH', { title: 'Module 1B' }),
          sectionParams,
        ),
      () =>
        deleteSection(
          new Request('http://localhost/api/admin/courses/course-1/sections/sec-1', { method: 'DELETE' }),
          sectionParams,
        ),
    ];

    for (const invoke of calls) {
      mocks.auth.mockResolvedValueOnce(null);
      expect((await invoke()).status).toBe(401);

      mocks.auth.mockResolvedValueOnce(studentSession);
      expect((await invoke()).status).toBe(403);
    }

    expect(mocks.createCourseSection).not.toHaveBeenCalled();
    expect(mocks.deleteCourseSection).not.toHaveBeenCalled();
    expect(mocks.updatedValues).toHaveLength(0);
  });
});

describe('POST /api/admin/courses/[id]/sections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(adminSession);
    mocks.createCourseSection.mockResolvedValue('sec-new');
  });

  it.each([
    ['missing title', {}],
    ['blank title', { title: '   ' }],
    ['overlong title', { title: 'a'.repeat(256) }],
    ['unexpected extra property', { title: 'Valid', extra: 'nope' }],
  ])('rejects %s with 400 without creating a section', async (_label, payload) => {
    const res = await createSection(
      jsonReq('http://localhost/api/admin/courses/course-1/sections', 'POST', payload),
      courseParams,
    );

    expect(res.status).toBe(400);
    expect(mocks.createCourseSection).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await createSection(
      new Request('http://localhost/api/admin/courses/course-1/sections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid',
      }),
      courseParams,
    );

    expect(res.status).toBe(400);
    expect(mocks.createCourseSection).not.toHaveBeenCalled();
  });

  it('creates a trimmed section and logs audit', async () => {
    const res = await createSection(
      jsonReq('http://localhost/api/admin/courses/course-1/sections', 'POST', {
        title: '  Getting Started  ',
      }),
      courseParams,
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toEqual({ message: 'เพิ่มหมวดสำเร็จ', sectionId: 'sec-new' });
    expect(mocks.createCourseSection).toHaveBeenCalledWith('course-1', 'Getting Started');
    expect(mocks.logAudit).toHaveBeenCalledWith({
      userId: 'admin-1',
      action: 'create',
      entityType: 'course_section',
      entityId: 'sec-new',
      newValue: 'Getting Started',
    });
  });

  it('logs error and returns 500 when createCourseSection fails', async () => {
    mocks.createCourseSection.mockRejectedValueOnce(new Error('insert failed'));

    const res = await createSection(
      jsonReq('http://localhost/api/admin/courses/course-1/sections', 'POST', { title: 'Module 1' }),
      courseParams,
    );

    expect(res.status).toBe(500);
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'admin.courses.id.sections.create_failed' },
    );
  });
});

describe('PATCH /api/admin/courses/[id]/sections/[sectionId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.updatedValues.length = 0;
    mocks.shouldThrowDb = false;
    mocks.auth.mockResolvedValue(adminSession);
  });

  it('rejects invalid payload with 400 before reading section', async () => {
    const res = await renameSection(
      jsonReq('http://localhost/api/admin/courses/course-1/sections/sec-1', 'PATCH', { title: '   ' }),
      sectionParams,
    );

    expect(res.status).toBe(400);
    expect(mocks.updatedValues).toHaveLength(0);
  });

  it('returns 404 when section does not belong to the course', async () => {
    mocks.selectResults.push([]);

    const res = await renameSection(
      jsonReq('http://localhost/api/admin/courses/course-1/sections/sec-1', 'PATCH', { title: 'Renamed' }),
      sectionParams,
    );
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body).toEqual({ error: 'ไม่พบหมวดนี้ในคอร์ส' });
    expect(mocks.updatedValues).toHaveLength(0);
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidateCoursePagesById).not.toHaveBeenCalled();
  });

  it('renames section, logs audit with old/new title, and revalidates course pages', async () => {
    mocks.selectResults.push([{ id: 'sec-1', title: 'Old Title' }]);

    const res = await renameSection(
      jsonReq('http://localhost/api/admin/courses/course-1/sections/sec-1', 'PATCH', {
        title: '  New Title  ',
      }),
      sectionParams,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ message: 'แก้ชื่อหมวดสำเร็จ' });
    expect(mocks.updatedValues).toEqual([{ title: 'New Title' }]);
    expect(mocks.logAudit).toHaveBeenCalledWith({
      userId: 'admin-1',
      action: 'update',
      entityType: 'course_section',
      entityId: 'sec-1',
      oldValue: 'Old Title',
      newValue: 'New Title',
    });
    expect(mocks.revalidateCoursePagesById).toHaveBeenCalledWith('course-1');
  });

  it('logs error and returns 500 when DB throws during rename', async () => {
    mocks.shouldThrowDb = true;

    const res = await renameSection(
      jsonReq('http://localhost/api/admin/courses/course-1/sections/sec-1', 'PATCH', { title: 'New Title' }),
      sectionParams,
    );

    expect(res.status).toBe(500);
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'admin.courses.id.sections.update_failed' },
    );
  });
});

describe('DELETE /api/admin/courses/[id]/sections/[sectionId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.shouldThrowDb = false;
    mocks.auth.mockResolvedValue(adminSession);
  });

  it('returns 404 when section is missing', async () => {
    mocks.selectResults.push([]);

    const res = await deleteSection(
      new Request('http://localhost/api/admin/courses/course-1/sections/sec-1', { method: 'DELETE' }),
      sectionParams,
    );
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body).toEqual({ error: 'ไม่พบหมวดนี้ในคอร์ส' });
    expect(mocks.deleteCourseSection).not.toHaveBeenCalled();
  });

  it('propagates domain error status when deleteCourseSection returns ok: false', async () => {
    mocks.selectResults.push([{ id: 'sec-1', title: 'Section 1' }]);
    mocks.deleteCourseSection.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: 'Section conflict',
    });

    const res = await deleteSection(
      new Request('http://localhost/api/admin/courses/course-1/sections/sec-1', { method: 'DELETE' }),
      sectionParams,
    );
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ error: 'Section conflict' });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidateCoursePagesById).not.toHaveBeenCalled();
  });

  it('deletes section, logs audit, and revalidates course pages', async () => {
    mocks.selectResults.push([{ id: 'sec-1', title: 'Section 1' }]);
    mocks.deleteCourseSection.mockResolvedValueOnce({ ok: true });

    const res = await deleteSection(
      new Request('http://localhost/api/admin/courses/course-1/sections/sec-1', { method: 'DELETE' }),
      sectionParams,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ message: 'ลบหมวดสำเร็จ' });
    expect(mocks.deleteCourseSection).toHaveBeenCalledWith('course-1', 'sec-1');
    expect(mocks.logAudit).toHaveBeenCalledWith({
      userId: 'admin-1',
      action: 'delete',
      entityType: 'course_section',
      entityId: 'sec-1',
      oldValue: 'Section 1',
    });
    expect(mocks.revalidateCoursePagesById).toHaveBeenCalledWith('course-1');
  });

  it('logs error and returns 500 when deleteCourseSection throws', async () => {
    mocks.selectResults.push([{ id: 'sec-1', title: 'Section 1' }]);
    mocks.deleteCourseSection.mockRejectedValueOnce(new Error('delete failed'));

    const res = await deleteSection(
      new Request('http://localhost/api/admin/courses/course-1/sections/sec-1', { method: 'DELETE' }),
      sectionParams,
    );

    expect(res.status).toBe(500);
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'admin.courses.id.sections.delete_failed' },
    );
  });
});
