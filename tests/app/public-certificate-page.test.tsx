import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getPublicCertificateVerificationMock, checkRateLimitMock, notFoundMock } = vi.hoisted(() => ({
  getPublicCertificateVerificationMock: vi.fn(),
  checkRateLimitMock: vi.fn(),
  notFoundMock: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('next/navigation', () => ({
  notFound: notFoundMock,
}));
vi.mock('@/lib/certificates/credentials', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/certificates/credentials')>();
  return {
    ...actual,
    getPublicCertificateVerification: getPublicCertificateVerificationMock,
  };
});
vi.mock('@/lib/security/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/security/rate-limit')>();
  return {
    ...actual,
    checkRateLimit: checkRateLimitMock,
  };
});
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/layout/Navbar', () => ({ default: () => <div data-layout="navbar" /> }));
vi.mock('@/components/layout/Footer', () => ({ default: () => <div data-layout="footer" /> }));
vi.mock('@/components/certificate/CertificateCard', () => ({
  default: ({ cert }: { cert: Record<string, unknown> }) => (
    <div data-certificate={JSON.stringify(cert)} />
  ),
}));

import CertificatePage, { generateMetadata } from '@/app/certificate/[code]/page';

describe('public certificate page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkRateLimitMock.mockReturnValue({
      success: true,
      remaining: 29,
      resetTime: Date.now() + 60_000,
    });
  });

  it('renders from the minimal public verification projection', async () => {
    getPublicCertificateVerificationMock.mockResolvedValue({
      kind: 'active',
      credential: {
        code: 'CERT-PUBLIC',
        recipientName: 'Learner',
        courseTitle: 'TypeScript',
        courseSlug: 'typescript',
        completedAt: '2026-08-01T00:00:00.000Z',
        issuedAt: '2026-08-02T00:00:00.000Z',
        revokedAt: null,
      },
    });

    const html = renderToStaticMarkup(await CertificatePage({
      params: Promise.resolve({ code: 'CERT-PUBLIC' }),
    }));

    expect(getPublicCertificateVerificationMock).toHaveBeenCalledWith('CERT-PUBLIC');
    expect(html).toContain('CERT-PUBLIC');
    expect(html).not.toContain('userId');
    expect(html).not.toContain('courseId');
    expect(html).not.toContain('revokedReason');
  });

  it('rejects malformed certificate codes before rate limiting or querying verification store', async () => {
    await expect(
      CertificatePage({ params: Promise.resolve({ code: '../etc/passwd' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');

    expect(checkRateLimitMock).not.toHaveBeenCalled();
    expect(getPublicCertificateVerificationMock).not.toHaveBeenCalled();
  });

  it('throttles repeated lookups by client IP before querying verification store', async () => {
    checkRateLimitMock.mockReturnValueOnce({
      success: false,
      remaining: 0,
      resetTime: Date.now() + 30_000,
    });

    const html = renderToStaticMarkup(await CertificatePage({
      params: Promise.resolve({ code: 'CERT-ABCD-2345' }),
    }));

    expect(html).toContain('data-verification-status="rate-limited"');
    expect(getPublicCertificateVerificationMock).not.toHaveBeenCalled();
  });

  it('does not import database authority into the public page', () => {
    const pageSource = readFileSync('src/app/certificate/[code]/page.tsx', 'utf8');
    const layoutSource = readFileSync('src/app/certificate/[code]/layout.tsx', 'utf8');
    const lookupSource = readFileSync('src/app/certificate/[code]/lookup.ts', 'utf8');

    expect(lookupSource).toContain('getPublicCertificateVerification');
    for (const source of [pageSource, layoutSource, lookupSource]) {
      expect(source).not.toContain("from '@/lib/db'");
      expect(source).not.toContain("from '@/lib/db/schema'");
    }
  });

  it.each(['active', 'revoked', 'not_found'])('metadata describes %s without indexing private names', async (kind) => {
    getPublicCertificateVerificationMock.mockResolvedValue(kind === 'not_found' ? { kind } : {
      kind, credential: { code: 'CERT-META', recipientName: 'Learner', courseTitle: 'TypeScript', revokedAt: kind === 'revoked' ? '2026-08-01' : null },
    });
    const metadata = await generateMetadata({ params: Promise.resolve({ code: 'CERT-META' }) });
    expect(metadata.robots).toEqual({ index: false, follow: false });
    if (kind === 'revoked') { expect(metadata.title).toBe('ใบรับรองถูกเพิกถอนแล้ว'); expect(metadata.description).toContain('ไม่สามารถใช้เป็นหลักฐาน'); }
    if (kind === 'not_found') expect(metadata.title).toBe('ไม่พบใบรับรอง');
  });
});
