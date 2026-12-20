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

describe('POST /api/certificates/repair', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    consumeAuthRateLimitMock.mockResolvedValue({ success: true, remaining: 9, resetTime: Date.now() + 60_000 });
  });

  it('rejects an unauthenticated repair before reading or mutating certificate state', async () => {
    authMock.mockResolvedValue(null);

    const response = await POST(new Request('http://localhost/api/certificates/repair', {
      method: 'POST',
      body: JSON.stringify({ courseSlug: 'typescript' }),
    }));

    expect(response.status).toBe(401);
    expect(consumeAuthRateLimitMock).not.toHaveBeenCalled();
    expect(repairOwnerCertificateMock).not.toHaveBeenCalled();
  });
});
