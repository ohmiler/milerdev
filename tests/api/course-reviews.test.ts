import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientThrottleKey: vi.fn(),
  rateLimitResponse: vi.fn(),
  getCourseReviewStats: vi.fn(),
  revalidateCoursePages: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  whereArgs: [] as unknown[],
  insertedValues: [] as unknown[],
  insertError: null as unknown,
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/courses/review-stats', () => ({
  getCourseReviewStats: mocks.getCourseReviewStats,
}));
vi.mock('@/lib/courses/revalidate', () => ({
  revalidateCoursePages: mocks.revalidateCoursePages,
}));
vi.mock('@/lib/security/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientThrottleKey: mocks.getClientThrottleKey,
  rateLimitResponse: mocks.rateLimitResponse,
  rateLimits: {
    general: { maxRequests: 60, windowMs: 60_000 },
    sensitive: { maxRequests: 10, windowMs: 60_000 },
  },
}));
vi.mock('@/lib/db', () => {
  const select = () => {
    const chain: Record<string, unknown> = {
      from: () => chain,
      leftJoin: () => chain,
      where: (arg: unknown) => {
        mocks.whereArgs.push(arg);
        return chain;
      },
      orderBy: () => chain,
      limit: () => chain,
      offset: () => chain,
      then: (resolve: (rows: unknown[]) => unknown) => resolve(mocks.selectResults.shift() ?? []),
    };
    return chain;
  };
  const insert = () => ({
    values: async (val: unknown) => {
      if (mocks.insertError) {
        const err = mocks.insertError;
        mocks.insertError = null;
        throw err;
      }
      mocks.insertedValues.push(val);
    },
  });
  return { db: { select, insert } };
});

import { GET, POST } from '@/app/api/courses/[slug]/reviews/route';

function collectBoundParams(node: unknown, out: unknown[] = []): unknown[] {
  if (!node || typeof node !== 'object') return out;
  if ('value' in node && 'encoder' in node) {
    out.push((node as { value: unknown }).value);
    return out;
  }
  if ('queryChunks' in node && Array.isArray((node as { queryChunks: unknown[] }).queryChunks)) {
    for (const chunk of (node as { queryChunks: unknown[] }).queryChunks) {
      collectBoundParams(chunk, out);
    }
  }
  return out;
}

const routeParams = { params: Promise.resolve({ slug: 'nextjs-course' }) };

describe('GET /api/courses/[slug]/reviews', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.whereArgs.length = 0;
    mocks.insertedValues.length = 0;
    mocks.checkRateLimit.mockReturnValue({ success: true, resetTime: Date.now() + 60_000 });
    mocks.getClientThrottleKey.mockReturnValue('ip:127.0.0.1');
    mocks.getCourseReviewStats.mockResolvedValue({
      averageRating: 4.5,
      totalReviews: 2,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 },
    });
  });

  it('returns 404 when the course does not exist or is unpublished', async () => {
    mocks.selectResults.push([]);

    const res = await GET(new Request('http://localhost/api/courses/missing/reviews'), routeParams);

    expect(res.status).toBe(404);
    expect(collectBoundParams(mocks.whereArgs[0])).toEqual(['nextjs-course', 'published']);
  });

  it('applies a valid rating filter between 1 and 5', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1' }],
      [{ id: 'rev-1', rating: 4, comment: 'Good', displayName: null, isVerified: true, createdAt: '2026-01-01', userName: 'Somchai' }],
      [{ count: 1 }],
    );

    const res = await GET(
      new Request('http://localhost/api/courses/nextjs-course/reviews?rating=4'),
      routeParams,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.reviews[0].displayName).toBe('Somchai');
    expect(body.reviews[0]).not.toHaveProperty('userName');
    expect(body.pagination).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });

    // whereArgs[0] is course lookup; whereArgs[1] and whereArgs[2] are list & count queries
    const listParams = collectBoundParams(mocks.whereArgs[1]);
    expect(listParams).toContain(4);
    expect(listParams.some((v) => typeof v === 'number' && Number.isNaN(v))).toBe(false);
  });

  it('falls back to glossary learner label ผู้เรียน when displayName and userName are null', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1' }],
      [{ id: 'rev-anon', rating: 5, comment: 'Great', displayName: null, isVerified: true, createdAt: '2026-01-01', userName: null }],
      [{ count: 1 }],
    );

    const res = await GET(
      new Request('http://localhost/api/courses/nextjs-course/reviews'),
      routeParams,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.reviews[0].displayName).toBe('ผู้เรียน');
  });

  it.each(['abc', '0', '6', '-1', '3.5', '3abc'])(
    'ignores invalid rating query param %j instead of passing NaN or out-of-range values to MySQL',
    async (badRating) => {
      mocks.selectResults.push([{ id: 'course-1' }], [], [{ count: 0 }]);

      const res = await GET(
        new Request(`http://localhost/api/courses/nextjs-course/reviews?rating=${encodeURIComponent(badRating)}`),
        routeParams,
      );

      expect(res.status).toBe(200);
      const listParams = collectBoundParams(mocks.whereArgs[1]);
      expect(listParams).toEqual(['course-1', false, true]);
      expect(listParams.some((v) => typeof v === 'number' && Number.isNaN(v))).toBe(false);
    },
  );
});

describe('POST /api/courses/[slug]/reviews', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.whereArgs.length = 0;
    mocks.insertedValues.length = 0;
    mocks.auth.mockResolvedValue({ user: { id: 'user-1', role: 'student' } });
    mocks.checkRateLimit.mockReturnValue({ success: true, resetTime: Date.now() + 60_000 });
  });

  function post(body: unknown) {
    return POST(
      new Request('http://localhost/api/courses/nextjs-course/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      routeParams,
    );
  }

  it('returns 401 when unauthenticated', async () => {
    mocks.auth.mockResolvedValueOnce(null);

    const res = await post({ rating: 5, comment: 'Great' });

    expect(res.status).toBe(401);
    expect(mocks.insertedValues).toHaveLength(0);
  });

  it.each([
    ['missing rating', {}],
    ['rating below 1', { rating: 0 }],
    ['rating above 5', { rating: 6 }],
    ['non-integer rating', { rating: 4.5 }],
    ['string rating', { rating: '5' }],
    ['non-string comment', { rating: 5, comment: 12345 }],
    ['comment over 2000 chars', { rating: 5, comment: 'a'.repeat(2001) }],
  ])('rejects %s with 400 without querying the database', async (_label, payload) => {
    const res = await post(payload);

    expect(res.status).toBe(400);
    expect(mocks.whereArgs).toHaveLength(0);
    expect(mocks.insertedValues).toHaveLength(0);
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await POST(
      new Request('http://localhost/api/courses/nextjs-course/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      }),
      routeParams,
    );

    expect(res.status).toBe(400);
    expect(mocks.insertedValues).toHaveLength(0);
  });

  it('creates a sanitized review for an enrolled student', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1' }],
      [{ id: 'enroll-1' }],
      [],
      [{ name: 'Nida' }],
    );

    const res = await post({ rating: 5, comment: '  <b>Great course!</b>  ' });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(mocks.insertedValues).toHaveLength(1);
    expect(mocks.insertedValues[0]).toMatchObject({
      userId: 'user-1',
      courseId: 'course-1',
      rating: 5,
      comment: 'Great course!',
      displayName: 'Nida',
    });
    expect(body.review.comment).toBe('Great course!');
    expect(mocks.revalidateCoursePages).toHaveBeenCalledWith('nextjs-course');
  });

  it('decodes HTML entities to plain text while stripping tags and keeping line breaks', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1' }],
      [{ id: 'enroll-1' }],
      [],
      [{ name: 'Nida' }],
    );

    const res = await post({
      rating: 5,
      comment: 'HTML & CSS: 1 < 2 && 3 > 1\n\n<script>alert(1)</script><b>เข้าใจง่าย</b>',
    });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.review.comment).toBe('HTML & CSS: 1 < 2 && 3 > 1\n\nเข้าใจง่าย');
    expect(mocks.insertedValues[0]).toMatchObject({
      comment: 'HTML & CSS: 1 < 2 && 3 > 1\n\nเข้าใจง่าย',
    });
    expect(mocks.revalidateCoursePages).toHaveBeenCalledWith('nextjs-course');
  });

  it('stores null comment when comment is omitted or whitespace-only', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1' }],
      [{ id: 'enroll-1' }],
      [],
      [{ name: 'Nida' }],
    );

    const res = await post({ rating: 4, comment: '   ' });

    expect(res.status).toBe(201);
    expect(mocks.insertedValues[0]).toMatchObject({
      rating: 4,
      comment: null,
    });
  });

  it('returns 403 when user is not enrolled', async () => {
    mocks.selectResults.push([{ id: 'course-1' }], []);

    const res = await post({ rating: 5, comment: 'Nice' });

    expect(res.status).toBe(403);
    expect(mocks.insertedValues).toHaveLength(0);
  });

  it('returns 409 when user already reviewed the course', async () => {
    mocks.selectResults.push([{ id: 'course-1' }], [{ id: 'enroll-1' }], [{ id: 'rev-existing' }]);

    const res = await post({ rating: 5, comment: 'Again' });

    expect(res.status).toBe(409);
    expect(mocks.insertedValues).toHaveLength(0);
  });

  it('maps a concurrent duplicate-key insert error to HTTP 409', async () => {
    mocks.selectResults.push(
      [{ id: 'course-1' }],
      [{ id: 'enroll-1' }],
      [],
      [{ name: 'Nida' }],
    );
    const driverErr = Object.assign(new Error("Duplicate entry 'user-1-course-1'"), { code: 'ER_DUP_ENTRY' });
    mocks.insertError = new Error('Failed query', { cause: driverErr });

    const res = await post({ rating: 5, comment: 'Concurrent submit' });
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ error: 'คุณรีวิวคอร์สนี้แล้ว' });
    expect(mocks.logError).not.toHaveBeenCalled();
    expect(mocks.revalidateCoursePages).not.toHaveBeenCalled();
  });
});
