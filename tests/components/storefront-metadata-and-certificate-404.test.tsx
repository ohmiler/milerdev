import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  getCertificate: vi.fn(),
  getPublishedBundleDetail: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  redirect: vi.fn(),
}));

vi.mock('@/app/certificate/[code]/lookup', () => ({
  getCertificate: mocks.getCertificate,
}));

vi.mock('@/lib/bundles/bundle-detail', () => ({
  getPublishedBundleDetail: mocks.getPublishedBundleDetail,
}));

import BundleDetailLayout from '@/app/bundles/[slug]/(detail)/layout';
import CertificateCodeLayout from '@/app/certificate/[code]/layout';
import { generateMetadata as generateCertificateMetadata } from '@/app/certificate/[code]/page';
import { generateMetadata as generateCoursesMetadata } from '@/app/courses/page';

describe('certificate and bundle true 404 boundaries and /courses metadata', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls notFound() inside CertificateCodeLayout before streaming when a code does not exist while metadata stays noindex', async () => {
    mocks.getCertificate.mockResolvedValue({ kind: 'not_found' });

    await expect(
      CertificateCodeLayout({
        params: Promise.resolve({ code: 'INVALID-CODE' }),
        children: 'child',
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');

    expect(mocks.notFound).toHaveBeenCalledTimes(1);

    const metadata = await generateCertificateMetadata({
      params: Promise.resolve({ code: 'INVALID-CODE' }),
    });
    expect(metadata).toEqual({
      title: 'ไม่พบใบรับรอง',
      robots: { index: false, follow: false },
    });
  });

  it('passes through CertificateCodeLayout children for found and rate-limited lookups', async () => {
    mocks.getCertificate.mockResolvedValueOnce({
      kind: 'found',
      credential: {
        code: 'CERT-1',
        recipientName: 'สมชาย',
        courseTitle: 'Next.js',
        completedAt: '2026-08-01T00:00:00.000Z',
        issuedAt: '2026-08-01T00:00:00.000Z',
        revokedAt: null,
        courseSlug: 'nextjs',
      },
    });
    expect(
      await CertificateCodeLayout({
        params: Promise.resolve({ code: 'CERT-1' }),
        children: 'ok-found',
      }),
    ).toBe('ok-found');

    mocks.getCertificate.mockResolvedValueOnce({ kind: 'rate_limited' });
    expect(
      await CertificateCodeLayout({
        params: Promise.resolve({ code: 'CERT-1' }),
        children: 'ok-rate-limited',
      }),
    ).toBe('ok-rate-limited');
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it('calls notFound() above the loading screen for an unknown bundle, and passes a published one through', async () => {
    const open = (slug: string) => BundleDetailLayout({ params: Promise.resolve({ slug }), children: 'bundle-page' });

    mocks.getPublishedBundleDetail.mockResolvedValueOnce(null);
    await expect(open('no-such-bundle')).rejects.toThrow('NEXT_NOT_FOUND');

    mocks.getPublishedBundleDetail.mockResolvedValueOnce({ slug: 'web-pack' });
    expect(await open('web-pack')).toBe('bundle-page');
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });

  it('emits catalog-specific openGraph and twitter metadata on /courses', async () => {
    const metadata = await generateCoursesMetadata({ searchParams: Promise.resolve({}) });

    // The home page is "คอร์สเขียนโปรแกรมออนไลน์ภาษาไทย"; the same title here made the two look alike in tabs and search results.
    expect(metadata.title).toBe('คอร์สเขียนโปรแกรมทั้งหมด');
    expect(metadata.alternates?.canonical).toBe('/courses');
    expect(metadata.openGraph).toEqual(
      expect.objectContaining({
        type: 'website',
        locale: 'th_TH',
        url: '/courses',
        siteName: 'MilerDev',
        title: 'คอร์สเขียนโปรแกรมทั้งหมด',
      }),
    );
    expect(metadata.twitter).toEqual(
      expect.objectContaining({
        card: 'summary_large_image',
        title: 'คอร์สเขียนโปรแกรมทั้งหมด',
      }),
    );

    const searchMetadata = await generateCoursesMetadata({
      searchParams: Promise.resolve({ search: 'React' }),
    });
    expect(searchMetadata.openGraph?.title).toBe('ผลการค้นหา "React"');
    expect(searchMetadata.robots).toEqual({ index: false, follow: true });
  });
});
