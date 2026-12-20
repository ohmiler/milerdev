import { beforeEach, expect, it, vi } from 'vitest';
import { auth } from '@/lib/auth';
import { consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { POST } from '@/app/api/checkout/review/route';
import { loadOrderReview } from '@/lib/commerce/order-review';

vi.mock('@/lib/commerce/order-review', () => ({ loadOrderReview: vi.fn(), OrderReviewError: class extends Error {} }));
vi.mock('@/lib/auth/rate-limit', () => ({
  consumeAuthRateLimit: vi.fn(),
  authRateLimitUnavailableResponse: () => new Response(null, { status: 503 }),
}));
vi.mock('@/lib/security/rate-limit', () => ({ rateLimits: { sensitive: { maxRequests: 10, windowMs: 60_000 } }, rateLimitResponse: () => new Response(null, { status: 429 }) }));
const request = (body: unknown) => new Request('http://localhost/api/checkout/review', { method: 'POST', body: JSON.stringify(body) });
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: 'member-1' } } as never);
  vi.mocked(consumeAuthRateLimit).mockResolvedValue({ success: true, remaining: 9, resetTime: Date.now() + 60_000 });
});

it('requires authentication before reading price and ownership', async () => {
  vi.mocked(auth).mockResolvedValue(null as never);
  expect((await POST(request({ courseId: 'course-1' }))).status).toBe(401);
  expect(loadOrderReview).not.toHaveBeenCalled();
});
it.each([{ courseId: 'course-1', amount: 1 }, { courseId: 'course-1', bundleId: 'bundle-1' }, { bundleId: 'bundle-1', couponCode: 'FREE' }, {}, { courseId: 'x'.repeat(37) }])('rejects invalid or client-authored quote data', async (body) => {
  expect((await POST(request(body))).status).toBe(400);
  expect(loadOrderReview).not.toHaveBeenCalled();
});
it('rate limits durably, fails closed with 503, and uses the authenticated owner for a private no-store review', async () => {
  vi.mocked(consumeAuthRateLimit).mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60_000 });
  expect((await POST(request({ courseId: 'course-1' }))).status).toBe(429);
  vi.mocked(consumeAuthRateLimit).mockRejectedValueOnce(new Error('Auth rate limiter unavailable'));
  expect((await POST(request({ courseId: 'course-1' }))).status).toBe(503);
  vi.mocked(loadOrderReview).mockResolvedValue({ action: 'pay' } as never);
  const response = await POST(request({ courseId: 'course-1' }));
  expect(loadOrderReview).toHaveBeenCalledWith('member-1', { courseId: 'course-1' });
  expect(response.headers.get('cache-control')).toBe('private, no-store');
});
