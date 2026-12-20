import { beforeEach, describe, expect, it, vi } from 'vitest';

const { authMock, consumeAuthRateLimitMock, repairOwnerCertificateMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  consumeAuthRateLimitMock: vi.fn(),
  repairOwnerCertificateMock: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: authMock }));
vi.mock('@/lib/auth/rate-limit', () => ({
  consumeAuthRateLimit: consumeAuthRateLimitMock,
  authRateLimitUnavailableResponse: vi.fn(() => new Response(null, { status: 503 })),
}));
vi.mock('@/lib/certificates/credentials', () => ({
  repairOwnerCertificate: repairOwnerCertificateMock,
}));
vi.mock('@/lib/security/rate-limit', () => ({
  rateLimits: { sensitive: { maxRequests: 10, windowMs: 60_000 } },
  rateLimitResponse: vi.fn(() => new Response(null, { status: 429 })),
}));

import { POST } from '@/app/api/certificates/repair/route';

describe('POST /api/certificates/repair rate limit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.mockResolvedValue({ user: { id: 'member-1' } });
  });

  it('rate-limits the authenticated owner durably before parsing or repairing', async () => {
    consumeAuthRateLimitMock.mockResolvedValue({ success: false, remaining: 0, resetTime: Date.now() + 60_000 });

    const response = await POST(new Request('http://localhost/api/certificates/repair', {
      method: 'POST',
      body: JSON.stringify({ courseSlug: 'typescript' }),
    }));

    expect(response.status).toBe(429);
    expect(consumeAuthRateLimitMock).toHaveBeenCalledWith({
      namespace: 'certificate-repair',
      identifier: 'member-1',
      maxRequests: 10,
      windowMs: 60_000,
    });
    expect(repairOwnerCertificateMock).not.toHaveBeenCalled();
  });

  it('fails closed with 503 when durable rate limiter is unavailable', async () => {
    consumeAuthRateLimitMock.mockRejectedValue(new Error('Auth rate limiter unavailable'));

    const response = await POST(new Request('http://localhost/api/certificates/repair', {
      method: 'POST',
      body: JSON.stringify({ courseSlug: 'typescript' }),
    }));

    expect(response.status).toBe(503);
    expect(repairOwnerCertificateMock).not.toHaveBeenCalled();
  });
});
