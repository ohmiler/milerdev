import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  checkRateLimit: vi.fn(),
  rateLimitResponse: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/db', () => {
  const select = () => {
    const chain: Record<string, unknown> = {
      from: () => chain,
      innerJoin: () => chain,
      where: () => chain,
      limit: () => chain,
      then: (resolve: (rows: unknown[]) => unknown) => resolve(mocks.selectResults.shift() ?? []),
    };
    return chain;
  };
  return { db: { select } };
});
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn() }));
vi.mock('@/lib/learning/progress', () => ({ updateLearningProgress: vi.fn() }));
vi.mock('@/lib/security/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  rateLimits: { general: { maxRequests: 100, windowMs: 60_000 } },
  rateLimitResponse: mocks.rateLimitResponse,
}));

import { auth } from '@/lib/auth';
import { updateLearningProgress } from '@/lib/learning/progress';

async function post(body: unknown) {
  const { POST } = await import('@/app/api/progress/route');
  return POST(new Request('http://localhost/api/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
}

async function get(query = '') {
  const { GET } = await import('@/app/api/progress/route');
  return GET(new Request(`http://localhost/api/progress${query}`));
}

describe('POST /api/progress contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never);
    mocks.checkRateLimit.mockReturnValue({
      success: true,
      remaining: 99,
      resetTime: Date.now() + 60_000,
    });
    mocks.rateLimitResponse.mockReturnValue(new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 }));
    vi.mocked(updateLearningProgress).mockResolvedValue({
      status: 'saved',
      courseCompleted: false,
      courseId: 'course-1',
      enrollmentId: 'enrollment-1',
    });
  });

  it('passes only validated progress and the server-derived user identity', async () => {
    const response = await post({
      lessonId: 'lesson-1',
      watchTimeSeconds: 12,
      completed: true,
    });

    expect(response.status).toBe(200);
    expect(updateLearningProgress).toHaveBeenCalledWith({
      userId: 'user-1',
      lessonId: 'lesson-1',
      watchTimeSeconds: 12,
      completed: true,
    });
  });

  it.each([
    {},
    { lessonId: '' },
    { lessonId: 'lesson-1' },
    { lessonId: 'lesson-1', watchTimeSeconds: -1 },
    { lessonId: 'lesson-1', watchTimeSeconds: 1.5 },
    { lessonId: 'lesson-1', completed: 'yes' },
    { lessonId: 'lesson-1', completed: true, videoUrl: 'private' },
  ])('rejects invalid or unrestricted progress bodies', async (body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect(updateLearningProgress).not.toHaveBeenCalled();
  });

  it('keeps not-found and enrollment authorization outcomes distinct', async () => {
    vi.mocked(updateLearningProgress).mockResolvedValueOnce({ status: 'not_found' });
    expect((await post({ lessonId: 'lesson-1', completed: true })).status).toBe(404);

    vi.mocked(updateLearningProgress).mockResolvedValueOnce({ status: 'forbidden' });
    expect((await post({ lessonId: 'lesson-1', completed: true })).status).toBe(403);
  });
});

describe('GET /api/progress authorization and rate limit contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never);
    mocks.checkRateLimit.mockReturnValue({
      success: true,
      remaining: 99,
      resetTime: Date.now() + 60_000,
    });
    mocks.rateLimitResponse.mockReturnValue(new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 }));
  });

  it('returns 401 when unauthenticated without rate limiting', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);

    const response = await get('?courseId=course-1');

    expect(response.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
  });

  it('enforces per-user rate limit on GET /api/progress', async () => {
    mocks.checkRateLimit.mockReturnValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 30_000 });

    const response = await get('?courseId=course-1');

    expect(response.status).toBe(429);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('progress:user-1', expect.any(Object));
  });

  it('returns 400 when courseId is missing or oversized', async () => {
    expect((await get()).status).toBe(400);
    expect((await get(`?courseId=${'c'.repeat(37)}`)).status).toBe(400);
  });

  it('returns 404 when the course does not exist', async () => {
    mocks.selectResults.push([], []);

    const response = await get('?courseId=missing');

    expect(response.status).toBe(404);
  });

  it('returns 403 for an unpublished course without active enrollment', async () => {
    mocks.selectResults.push([{ id: 'course-1', status: 'draft' }], []);

    const response = await get('?courseId=course-1');

    expect(response.status).toBe(403);
  });

  it('returns 403 for an unpurchased published course with no free-preview lessons', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1', status: 'published' }],
      [],
      [],
    );

    const response = await get('?courseId=course-1');

    expect(response.status).toBe(403);
  });

  it('returns only free-preview progress for an unpurchased published course with free previews', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1', status: 'published' }],
      [],
      [{ id: 'lesson-preview' }],
      [{ lessonId: 'lesson-preview', completed: false, watchTimeSeconds: 45 }],
    );

    const response = await get('?courseId=course-1');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      progress: [{ lessonId: 'lesson-preview', completed: false, watchTimeSeconds: 45 }],
    });
  });

  it('returns full course progress for an actively enrolled learner even on an archived course', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1', status: 'archived' }],
      [{ id: 'enr-1' }],
      [{ id: 'lesson-1' }, { id: 'lesson-2' }],
      [{ lessonId: 'lesson-1', completed: true, watchTimeSeconds: 120 }],
    );

    const response = await get('?courseId=course-1');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      progress: [
        { lessonId: 'lesson-1', completed: true, watchTimeSeconds: 120 },
        { lessonId: 'lesson-2', completed: false, watchTimeSeconds: 0 },
      ],
    });
  });
});
