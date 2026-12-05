import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  dbLimit: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientThrottleKey: vi.fn(),
  rateLimitResponse: vi.fn(),
  generateSignedVideoUrl: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: mocks.dbLimit,
  },
}));

vi.mock('@/lib/security/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientThrottleKey: mocks.getClientThrottleKey,
  rateLimitResponse: mocks.rateLimitResponse,
  rateLimits: { general: { maxRequests: 100, windowMs: 60_000 } },
}));

vi.mock('@/lib/bunny/stream', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/bunny/stream')>()),
  generateSignedVideoUrl: mocks.generateSignedVideoUrl,
}));

vi.mock('@/lib/error-handler', () => ({
  logError: mocks.logError,
}));

import { GET } from '@/app/api/courses/[slug]/preview-video/route';

const SAMPLE_GUID = 'b7bdef9b-1234-4567-89ab-cdef01234567';

function callGet(slug = 'nextjs-course') {
  return GET(
    new Request(`http://localhost/api/courses/${slug}/preview-video`),
    { params: Promise.resolve({ slug }) },
  );
}

describe('GET /api/courses/[slug]/preview-video', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientThrottleKey.mockReturnValue('203.0.113.10');
    mocks.checkRateLimit.mockReturnValue({ success: true, remaining: 99, resetTime: Date.now() + 60_000 });
    mocks.rateLimitResponse.mockReturnValue(new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 }));
  });

  it('returns a freshly signed Bunny URL with no-store caching for published courses', async () => {
    mocks.dbLimit.mockResolvedValueOnce([
      { previewVideoUrl: `https://iframe.mediadelivery.net/play/592809/${SAMPLE_GUID}` },
    ]);
    mocks.generateSignedVideoUrl.mockReturnValueOnce(
      `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}?token=fresh&expires=1999999999`,
    );

    const response = await callGet('nextjs-course');

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.generateSignedVideoUrl).toHaveBeenCalledWith(SAMPLE_GUID, 3600, '592809');
    await expect(response.json()).resolves.toEqual({
      previewVideoUrl: `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}?token=fresh&expires=1999999999`,
    });
  });

  it('returns a normalized non-Bunny preview URL without signing', async () => {
    mocks.dbLimit.mockResolvedValueOnce([
      { previewVideoUrl: '  https://www.youtube.com/watch?si=abc&v=dQw4w9WgXcQ  ' },
    ]);

    const response = await callGet('youtube-course');

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.generateSignedVideoUrl).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toEqual({
      previewVideoUrl: 'https://www.youtube.com/watch?si=abc&v=dQw4w9WgXcQ',
    });
  });

  it.each([
    ['missing or unpublished course', []],
    ['null preview video', [{ previewVideoUrl: null }]],
    ['whitespace preview video', [{ previewVideoUrl: '   ' }]],
    ['invalid preview video', [{ previewVideoUrl: 'javascript:alert(1)' }]],
  ])('returns 404 for %s', async (_label, rows) => {
    mocks.dbLimit.mockResolvedValueOnce(rows);

    const response = await callGet();

    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 429 when rate limited', async () => {
    mocks.checkRateLimit.mockReturnValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60_000 });

    const response = await callGet();

    expect(response.status).toBe(429);
    expect(mocks.dbLimit).not.toHaveBeenCalled();
  });

  it('logs and returns 500 when the query fails', async () => {
    mocks.dbLimit.mockRejectedValueOnce(new Error('db unavailable'));

    const response = await callGet();

    expect(response.status).toBe(500);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'courses.slug.preview_video.fetch_failed' },
    );
  });
});
