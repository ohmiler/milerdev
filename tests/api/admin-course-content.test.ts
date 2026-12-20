import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  dbLimit: vi.fn(),
  dbUpdate: vi.fn(),
  dbSet: vi.fn(),
  dbWhere: vi.fn(),
  dbDelete: vi.fn(),
  dbInsertValues: vi.fn(),
  dbBatch: vi.fn(),
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/auditLog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auditLog')>()),
  getAuditContext: vi.fn(),
  logAudit: mocks.logAudit,
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, revalidateTag: vi.fn() }));
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn() }));
vi.mock('@/lib/db', () => {
  const tx = {
    update: mocks.dbUpdate,
    delete: mocks.dbDelete,
    insert: vi.fn(() => ({ values: mocks.dbInsertValues })),
  };
  return {
    db: {
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: mocks.dbLimit,
      update: mocks.dbUpdate,
      delete: mocks.dbDelete,
      insert: vi.fn(() => ({ values: mocks.dbInsertValues })),
      batch: mocks.dbBatch,
      transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    },
  };
});

import { PUT } from '@/app/api/admin/courses/[id]/route';

const session = { user: { id: 'admin-a', role: 'admin' }, expires: '2099-01-01T00:00:00.000Z' };
const routeParams = { params: Promise.resolve({ id: 'course-a' }) };
const existingCourse = {
  id: 'course-a',
  slug: 'course-a',
  title: 'Course A',
  description: null,
  price: '100.00',
  thumbnailUrl: null,
  certificateColor: '#00abff',
  certificateHeaderImage: null,
  previewVideoUrl: null,
  promoPrice: null,
  promoStartsAt: null,
  promoEndsAt: null,
  instructorId: null,
  summary: 'Old summary',
  learningOutcomes: ['Old outcome'],
  targetAudience: null,
  prerequisites: null,
  prerequisiteCourseId: null as string | null,
};

function put(body: unknown) {
  return PUT(new Request('http://localhost/api/admin/courses/course-a', {
    method: 'PUT',
    body: JSON.stringify(body),
  }), routeParams);
}

describe('Admin course page content', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session });
    mocks.dbWhere.mockResolvedValue(undefined);
    mocks.dbSet.mockReturnValue({ where: mocks.dbWhere });
    mocks.dbUpdate.mockReturnValue({ set: mocks.dbSet });
    mocks.dbDelete.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mocks.dbInsertValues.mockResolvedValue(undefined);
    mocks.dbBatch.mockImplementation(async (queries: Promise<unknown>[]) => Promise.all(queries));
  });

  it('stores trimmed lists without blank items, and blanks as null', async () => {
    mocks.dbLimit.mockResolvedValueOnce([existingCourse]);

    const response = await put({
      summary: '  เรียน React จนสร้างเว็บแอปได้  ',
      learningOutcomes: [' ใช้ Hooks ', '', 'สร้างโปรเจกต์จริง'],
      targetAudience: [],
      prerequisites: ['   '],
    });

    expect(response.status).toBe(200);
    expect(mocks.dbSet).toHaveBeenCalledWith(expect.objectContaining({
      summary: 'เรียน React จนสร้างเว็บแอปได้',
      learningOutcomes: ['ใช้ Hooks', 'สร้างโปรเจกต์จริง'],
      targetAudience: null,
      prerequisites: null,
    }));
  });

  it('keeps content the request does not mention', async () => {
    mocks.dbLimit.mockResolvedValueOnce([existingCourse]);

    await put({ title: 'Course A v2' });

    expect(mocks.dbSet).toHaveBeenCalledWith(expect.objectContaining({
      summary: 'Old summary',
      learningOutcomes: ['Old outcome'],
      prerequisiteCourseId: null,
    }));
  });

  it('links a course to take first when it is another course still on sale', async () => {
    mocks.dbLimit
      .mockResolvedValueOnce([existingCourse])
      .mockResolvedValueOnce([{ status: 'published' }]);

    const response = await put({ prerequisiteCourseId: 'course-js' });

    expect(response.status).toBe(200);
    expect(mocks.dbSet).toHaveBeenCalledWith(expect.objectContaining({ prerequisiteCourseId: 'course-js' }));
  });

  it.each([
    ['the course itself', 'course-a', []],
    ['a missing course', 'course-gone', [[]]],
    ['an archived course', 'course-old', [[{ status: 'archived' }]]],
  ])('rejects %s as the course to take first, without writing', async (_label, prerequisiteCourseId, lookups) => {
    mocks.dbLimit.mockResolvedValueOnce([existingCourse]);
    for (const rows of lookups) mocks.dbLimit.mockResolvedValueOnce(rows);

    const response = await put({ prerequisiteCourseId });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: 'INVALID_PREREQUISITE' });
    expect(mocks.dbUpdate).not.toHaveBeenCalled();
  });

  it('rejects a summary over 300 characters and more than 8 items in a list', async () => {
    expect((await put({ summary: 'ก'.repeat(301) })).status).toBe(400);
    expect((await put({ learningOutcomes: Array.from({ length: 9 }, (_, index) => `ข้อ ${index}`) })).status).toBe(400);
    expect(mocks.dbUpdate).not.toHaveBeenCalled();
  });

  it('normalizes supported preview video URLs and stores whitespace-only values as null', async () => {
    mocks.dbLimit.mockResolvedValueOnce([existingCourse]);
    const validResponse = await put({
      previewVideoUrl: '  https://www.youtube.com/watch?si=abc&v=dQw4w9WgXcQ  ',
    });
    expect(validResponse.status).toBe(200);
    expect(mocks.dbSet).toHaveBeenCalledWith(expect.objectContaining({
      previewVideoUrl: 'https://www.youtube.com/watch?si=abc&v=dQw4w9WgXcQ',
    }));

    mocks.dbLimit.mockResolvedValueOnce([existingCourse]);
    const clearedResponse = await put({ previewVideoUrl: '   ' });
    expect(clearedResponse.status).toBe(200);
    expect(mocks.dbSet).toHaveBeenLastCalledWith(expect.objectContaining({
      previewVideoUrl: null,
    }));
  });

  it.each([
    'javascript:alert(1)',
    '/courses/course-a',
    'https://example.com/preview.mp4',
    'https://www.youtube.com/channel/UC123',
  ])('rejects unsupported preview video URL %s without writing', async (previewVideoUrl) => {
    const response = await put({ previewVideoUrl });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: 'INVALID_REQUEST' });
    expect(mocks.dbUpdate).not.toHaveBeenCalled();
  });

  it('sanitizes rich HTML description on write and rejects negative price or promoPrice', async () => {
    mocks.dbLimit.mockResolvedValueOnce([existingCourse]);
    const sanitizedRes = await put({
      description: '<p>Course info</p><script>alert(1)</script><a href="javascript:alert(2)">click</a>',
    });

    expect(sanitizedRes.status).toBe(200);
    const writtenDescription = (mocks.dbSet.mock.calls[0]?.[0] as { description?: string }).description;
    expect(writtenDescription).toContain('<p>Course info</p>');
    expect(writtenDescription).not.toContain('<script>');
    expect(writtenDescription).not.toContain('javascript:');

    expect((await put({ price: -1 })).status).toBe(400);
    expect((await put({ price: '' })).status).toBe(400);
    expect((await put({ price: '   ' })).status).toBe(400);
    expect((await put({ price: '199.999' })).status).toBe(400);
    expect((await put({ price: '1e3' })).status).toBe(400);
    expect((await put({ promoPrice: '-99' })).status).toBe(400);
    expect((await put({ promoPrice: '99.999' })).status).toBe(400);
  });

  it('normalizes valid decimal prices to two decimal places and clears blank promoPrice to null', async () => {
    mocks.dbLimit.mockResolvedValueOnce([existingCourse]);
    const res = await put({ price: '1990.5', promoPrice: '' });

    expect(res.status).toBe(200);
    expect(mocks.dbSet).toHaveBeenLastCalledWith(expect.objectContaining({
      price: '1990.50',
      promoPrice: null,
    }));
  });

  it('deduplicates tagIds and inserts each tag atomically inside db.batch', async () => {
    mocks.dbLimit.mockResolvedValueOnce([existingCourse]);

    const response = await put({ tagIds: ['tag-1', 'tag-2', 'tag-1'] });

    expect(response.status).toBe(200);
    expect(mocks.dbBatch).toHaveBeenCalledTimes(1);
    expect(mocks.dbInsertValues).toHaveBeenCalledTimes(2);
    expect(mocks.dbInsertValues).toHaveBeenCalledWith(expect.objectContaining({ courseId: 'course-a', tagId: 'tag-1' }));
    expect(mocks.dbInsertValues).toHaveBeenCalledWith(expect.objectContaining({ courseId: 'course-a', tagId: 'tag-2' }));
  });

  it('removes legacy POST handler from public /api/courses route', async () => {
    const coursesRoute = await import('@/app/api/courses/route');
    expect('GET' in coursesRoute).toBe(true);
    expect('POST' in coursesRoute).toBe(false);
  });
});
