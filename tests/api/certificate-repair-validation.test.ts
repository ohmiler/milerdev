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

describe('POST /api/certificates/repair validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.mockResolvedValue({ user: { id: 'member-1' } });
    consumeAuthRateLimitMock.mockResolvedValue({ success: true, remaining: 9, resetTime: Date.now() + 60_000 });
  });

  it('accepts only a course slug and never trusts a client-supplied owner', async () => {
    const response = await POST(new Request('http://localhost/api/certificates/repair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseSlug: 'typescript', userId: 'other-member' }),
    }));

    expect(response.status).toBe(400);
    expect(repairOwnerCertificateMock).not.toHaveBeenCalled();
  });
});
