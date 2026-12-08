import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  logAudit: vi.fn(),
  revalidateCoursePagesById: vi.fn(),
  createLessonInSection: vi.fn(),
  recalculateCourseEnrollments: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  insertedValues: [] as unknown[],
  updatedValues: [] as unknown[],
  deleteCalled: 0,
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/courses/revalidate', () => ({
  revalidateCoursePagesById: mocks.revalidateCoursePagesById,
}));
vi.mock('@/lib/courses/course-structure-store', () => ({
  createLessonInSection: mocks.createLessonInSection,
}));
vi.mock('@/lib/learning/progress', () => ({
  recalculateCourseEnrollments: mocks.recalculateCourseEnrollments,
}));
vi.mock('@/lib/security/sanitize', () => ({
  sanitizeRichContent: (val: string) => val.replace(/<script>.*?<\/script>/g, ''),
}));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const select = () => {
    const chain: Record<string, unknown> = {
      from: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      for: () => chain,
      then: (resolve: (rows: unknown[]) => unknown) => resolve(mocks.selectResults.shift() ?? []),
    };
    return chain;
  };
  const insert = () => ({
    values: async (val: unknown) => {
      mocks.insertedValues.push(val);
    },
  });
  const update = () => ({
    set: (val: unknown) => {
      mocks.updatedValues.push(val);
      return { where: async () => undefined };
    },
  });
  const del = () => ({
    where: async () => {
      mocks.deleteCalled += 1;
    },
  });
  const dbObj = {
    select,
    insert,
    update,
    delete: del,
    transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(dbObj),
  };
  return { db: dbObj };
});

import {
  GET as getCourseLessons,
  POST as createLesson,
} from '@/app/api/admin/courses/[id]/lessons/route';
import {
  GET as getLesson,
  PUT as updateLesson,
  DELETE as deleteLesson,
} from '@/app/api/admin/lessons/[lessonId]/route';

const adminSession = { user: { id: 'admin-1', role: 'admin' } };
const studentSession = { user: { id: 'student-1', role: 'student' } };
const courseParams = { params: Promise.resolve({ id: 'course-1' }) };
const lessonParams = { params: Promise.resolve({ lessonId: 'lesson-1' }) };

const existingLesson = {
  id: 'lesson-1',
  courseId: 'course-1',
  sectionId: null,
  title: 'Original Lesson',
  content: '<p>Hello</p>',
  videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  videoDuration: 180,
  orderIndex: 100,
  isFreePreview: false,
};

function jsonReq(url: string, method: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('admin lessons routes auth (requireAdmin)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.insertedValues.length = 0;
    mocks.updatedValues.length = 0;
    mocks.deleteCalled = 0;
  });

  it('returns 401 when unauthenticated and 403 for non-admin across all handlers', async () => {
    const calls = [
      () => getCourseLessons(new Request('http://localhost/api/admin/courses/course-1/lessons'), courseParams),
      () => createLesson(jsonReq('http://localhost/api/admin/courses/course-1/lessons', 'POST', { title: 'A' }), courseParams),
      () => getLesson(new Request('http://localhost/api/admin/lessons/lesson-1'), lessonParams),
      () => updateLesson(jsonReq('http://localhost/api/admin/lessons/lesson-1', 'PUT', { title: 'B' }), lessonParams),
      () => deleteLesson(new Request('http://localhost/api/admin/lessons/lesson-1', { method: 'DELETE' }), lessonParams),
    ];

    for (const invoke of calls) {
      mocks.auth.mockResolvedValueOnce(null);
      expect((await invoke()).status).toBe(401);

      mocks.auth.mockResolvedValueOnce(studentSession);
      expect((await invoke()).status).toBe(403);
    }
  });
});

describe('POST /api/admin/courses/[id]/lessons validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.insertedValues.length = 0;
    mocks.auth.mockResolvedValue(adminSession);
  });

  it.each([
    ['missing title', {}],
    ['blank title', { title: '   ' }],
    ['non-numeric videoDuration string', { title: 'Intro', videoDuration: 'abc' }],
    ['negative videoDuration', { title: 'Intro', videoDuration: -10 }],
    ['decimal videoDuration', { title: 'Intro', videoDuration: 12.5 }],
    ['boolean videoDuration', { title: 'Intro', videoDuration: true }],
    ['overlong sectionId', { title: 'Intro', sectionId: 's'.repeat(37) }],
    ['unsupported arbitrary videoUrl', { title: 'Intro', videoUrl: 'https://video.example.com/intro' }],
    ['javascript videoUrl', { title: 'Intro', videoUrl: 'javascript:alert(1)' }],
    ['overlong content (>100k)', { title: 'Intro', content: 'a'.repeat(100_001) }],
  ])('rejects %s with 400 without writing to the database', async (_label, payload) => {
    const res = await createLesson(
      jsonReq('http://localhost/api/admin/courses/course-1/lessons', 'POST', payload),
      courseParams,
    );

    expect(res.status).toBe(400);
    expect(mocks.insertedValues).toHaveLength(0);
    expect(mocks.createLessonInSection).not.toHaveBeenCalled();
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await createLesson(
      new Request('http://localhost/api/admin/courses/course-1/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{bad',
      }),
      courseParams,
    );

    expect(res.status).toBe(400);
    expect(mocks.insertedValues).toHaveLength(0);
  });

  it('creates a lesson with safe integer videoDuration from numeric string and defaults empty duration to 0', async () => {
    mocks.selectResults.push([{ orderIndex: 2 }]);

    const res = await createLesson(
      jsonReq('http://localhost/api/admin/courses/course-1/lessons', 'POST', {
        title: '  Lesson 1  ',
        content: '<p>Hi</p><script>alert(1)</script>',
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        videoDuration: '300',
        isFreePreview: true,
      }),
      courseParams,
    );

    expect(res.status).toBe(201);
    expect(mocks.insertedValues).toHaveLength(1);
    expect(mocks.insertedValues[0]).toMatchObject({
      courseId: 'course-1',
      title: 'Lesson 1',
      content: '<p>Hi</p>',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      videoDuration: 300,
      orderIndex: 3,
      isFreePreview: true,
    });
    expect(mocks.recalculateCourseEnrollments).toHaveBeenCalledWith(
      expect.anything(),
      'course-1',
      { markCompletedWhenFull: false },
    );
  });

  it('delegates to createLessonInSection when sectionId is provided', async () => {
    mocks.createLessonInSection.mockResolvedValueOnce({ ok: true });

    const res = await createLesson(
      jsonReq('http://localhost/api/admin/courses/course-1/lessons', 'POST', {
        title: 'Sectioned Lesson',
        videoDuration: '',
        sectionId: 'sec-1',
      }),
      courseParams,
    );

    expect(res.status).toBe(201);
    expect(mocks.createLessonInSection).toHaveBeenCalledWith(
      'course-1',
      'sec-1',
      expect.objectContaining({
        title: 'Sectioned Lesson',
        videoDuration: 0,
      }),
    );
  });
});

describe('PUT & DELETE /api/admin/lessons/[lessonId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.updatedValues.length = 0;
    mocks.deleteCalled = 0;
    mocks.auth.mockResolvedValue(adminSession);
  });

  it.each([
    ['blank title', { title: '   ' }],
    ['non-numeric videoDuration', { videoDuration: 'not-a-number' }],
    ['negative videoDuration', { videoDuration: -1 }],
    ['float videoDuration', { videoDuration: 9.5 }],
    ['negative orderIndex', { orderIndex: -1 }],
    ['unsupported arbitrary videoUrl', { videoUrl: 'https://evil.example/embed' }],
    ['javascript videoUrl', { videoUrl: 'javascript:alert(1)' }],
    ['overlong content (>100k)', { content: 'a'.repeat(100_001) }],
  ])('rejects invalid PUT payload (%s) with 400 before updating', async (_label, payload) => {
    const res = await updateLesson(
      jsonReq('http://localhost/api/admin/lessons/lesson-1', 'PUT', payload),
      lessonParams,
    );

    expect(res.status).toBe(400);
    expect(mocks.updatedValues).toHaveLength(0);
  });

  it('supports partial updates and preserves existing fields when videoDuration is empty', async () => {
    mocks.selectResults.push([existingLesson]);

    const res = await updateLesson(
      jsonReq('http://localhost/api/admin/lessons/lesson-1', 'PUT', {
        videoUrl: '',
        videoDuration: '',
      }),
      lessonParams,
    );

    expect(res.status).toBe(200);
    expect(mocks.updatedValues).toHaveLength(1);
    expect(mocks.updatedValues[0]).toEqual({
      title: 'Original Lesson',
      content: '<p>Hello</p>',
      videoUrl: null,
      videoDuration: 180,
      orderIndex: 100,
      isFreePreview: false,
    });
  });

  it('updates videoDuration to 0 when explicitly passed 0', async () => {
    mocks.selectResults.push([existingLesson]);

    const res = await updateLesson(
      jsonReq('http://localhost/api/admin/lessons/lesson-1', 'PUT', {
        videoDuration: 0,
      }),
      lessonParams,
    );

    expect(res.status).toBe(200);
    expect(mocks.updatedValues[0]).toMatchObject({ videoDuration: 0 });
  });

  it('returns 404 when updating or deleting a missing lesson', async () => {
    mocks.selectResults.push([]);
    const putRes = await updateLesson(
      jsonReq('http://localhost/api/admin/lessons/missing', 'PUT', { title: 'Updated' }),
      lessonParams,
    );
    expect(putRes.status).toBe(404);

    mocks.selectResults.push([]);
    const delRes = await deleteLesson(
      new Request('http://localhost/api/admin/lessons/missing', { method: 'DELETE' }),
      lessonParams,
    );
    expect(delRes.status).toBe(404);
    expect(mocks.deleteCalled).toBe(0);
  });

  it('rejects deleting the last lesson of a published course with 409', async () => {
    mocks.selectResults.push(
      [{ id: 'lesson-1', courseId: 'course-1', title: 'Only Lesson' }],
      [{ id: 'course-1', status: 'published' }],
      [{ lessonCount: 1 }],
    );

    const res = await deleteLesson(
      new Request('http://localhost/api/admin/lessons/lesson-1', { method: 'DELETE' }),
      lessonParams,
    );

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'LAST_LESSON_PUBLISHED_COURSE' });
    expect(mocks.deleteCalled).toBe(0);
    expect(mocks.recalculateCourseEnrollments).not.toHaveBeenCalled();
  });

  it('allows deleting the last lesson of a draft course and recalculates enrollments', async () => {
    mocks.selectResults.push(
      [{ id: 'lesson-1', courseId: 'course-1', title: 'Draft Lesson' }],
      [{ id: 'course-1', status: 'draft' }],
      [{ lessonCount: 1 }],
    );

    const res = await deleteLesson(
      new Request('http://localhost/api/admin/lessons/lesson-1', { method: 'DELETE' }),
      lessonParams,
    );

    expect(res.status).toBe(200);
    expect(mocks.deleteCalled).toBe(1);
    expect(mocks.recalculateCourseEnrollments).toHaveBeenCalledWith(
      expect.anything(),
      'course-1',
      { markCompletedWhenFull: true },
    );
  });

  it('deletes a non-final lesson of a published course and recalculates enrollments', async () => {
    mocks.selectResults.push(
      [{ id: 'lesson-1', courseId: 'course-1', title: 'Lesson 1' }],
      [{ id: 'course-1', status: 'published' }],
      [{ lessonCount: 2 }],
    );

    const res = await deleteLesson(
      new Request('http://localhost/api/admin/lessons/lesson-1', { method: 'DELETE' }),
      lessonParams,
    );

    expect(res.status).toBe(200);
    expect(mocks.deleteCalled).toBe(1);
    expect(mocks.recalculateCourseEnrollments).toHaveBeenCalledWith(
      expect.anything(),
      'course-1',
      { markCompletedWhenFull: true },
    );
  });
});
