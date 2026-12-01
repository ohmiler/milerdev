import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rows: [] as unknown[], fail: false, bundle: vi.fn(), promotion: vi.fn(), logError: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => { if (mocks.fail) throw new Error('db down'); return mocks.rows; } }) }) }),
  },
}));
vi.mock('@/lib/bundles/bundle-detail', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/bundles/bundle-detail')>()),
  getPublishedBundleDetail: mocks.bundle,
}));
vi.mock('@/lib/courses/site-promotion', () => ({ getSitePromotion: mocks.promotion }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));

import { getPurchaseContext, readPurchaseTarget } from '@/lib/courses/purchase-context';

const NOW = new Date('2026-12-01T05:00:00Z');
const DECEMBER_END = new Date('2026-12-31T16:59:00Z');

beforeEach(() => { vi.clearAllMocks(); mocks.rows = []; mocks.fail = false; mocks.promotion.mockResolvedValue(null); });

describe('the product a sign-in return path points at', () => {
  it('reads a course or a bundle page and nothing else', () => {
    expect(readPurchaseTarget('/courses/html-css-masterful')).toEqual({ kind: 'course', slug: 'html-css-masterful' });
    expect(readPurchaseTarget('/bundles/ultimate-frontend-mastery-pack')).toEqual({ kind: 'bundle', slug: 'ultimate-frontend-mastery-pack' });
    for (const path of ['/dashboard', '/courses', '/courses/html/learn', '/bundles/', '/courses/%E0%A4', '/courses/a.b']) {
      expect(readPurchaseTarget(path), path).toBeNull();
    }
  });
});

describe('what the buyer sees above the sign-in form', () => {
  it('shows a course at its promotion price beside the regular price, named after the month it ends', async () => {
    mocks.rows = [{ title: 'HTML CSS Masterful', thumbnailUrl: 'https://milerdev.b-cdn.net/courses/html.png', price: '2500.00', promoPrice: '1250.00', promoStartsAt: null, promoEndsAt: DECEMBER_END }];
    const purchase = await getPurchaseContext('/courses/html-css-masterful', NOW);
    expect(purchase).toEqual(expect.objectContaining({ kind: 'course', title: 'HTML CSS Masterful', promotionName: 'โปรธันวาคม' }));
    expect(purchase?.priceFormatted).toContain('1,250');
    expect(purchase?.compareFormatted).toContain('2,500');
  });

  it('shows the regular price alone once the promotion is over', async () => {
    mocks.rows = [{ title: 'HTML CSS Masterful', thumbnailUrl: null, price: '2500.00', promoPrice: '1250.00', promoStartsAt: null, promoEndsAt: new Date('2026-11-30T00:00:00Z') }];
    const purchase = await getPurchaseContext('/courses/html-css-masterful', NOW);
    expect(purchase?.priceFormatted).toContain('2,500');
    expect(purchase?.compareFormatted).toBeNull();
    expect(purchase?.promotionName).toBeNull();
  });

  it('shows nothing for a free course, a missing product or another page', async () => {
    mocks.rows = [{ title: 'ฟรี', thumbnailUrl: null, price: '0.00', promoPrice: null, promoStartsAt: null, promoEndsAt: null }];
    expect(await getPurchaseContext('/courses/free', NOW)).toBeNull();
    mocks.rows = [];
    expect(await getPurchaseContext('/courses/missing', NOW)).toBeNull();
    expect(await getPurchaseContext('/dashboard', NOW)).toBeNull();
    mocks.bundle.mockResolvedValue(null);
    expect(await getPurchaseContext('/bundles/missing', NOW)).toBeNull();
  });

  it('leaves the summary out instead of failing the sign-in page when the read fails', async () => {
    mocks.fail = true;
    expect(await getPurchaseContext('/courses/html-css-masterful', NOW)).toBeNull();
    expect(mocks.logError).toHaveBeenCalledWith(expect.any(Error), { action: 'auth.purchase_context.load_failed' });
  });

  it('shows a bundle against its courses bought separately, with the running promotion', async () => {
    mocks.promotion.mockResolvedValue({ label: 'ลด 50% ทุกคอร์ส', maxDiscountPercent: 50, endsAt: DECEMBER_END.toISOString() });
    const course = (id: string, price: string) => ({
      courseId: id, orderIndex: 0, courseTitle: id, courseSlug: id, coursePrice: price, coursePromoPrice: null, coursePromoStartsAt: null, coursePromoEndsAt: null,
      courseThumbnail: `https://milerdev.b-cdn.net/courses/${id}.png`, courseDescription: null, courseStatus: 'published', courseInstructorName: null,
      courseLessonCount: 10, courseDurationSeconds: 0, coursePreviewCount: 0, courseAverageRating: null, courseReviewCount: 0,
    });
    mocks.bundle.mockResolvedValue({ id: 'b1', slug: 'pack', title: 'Ultimate Frontend Mastery Pack', price: '2990.00', status: 'published', courses: [course('html', '2500.00'), course('js', '2500.00'), course('react', '1590.00'), course('figma', '1590.00')] });
    const purchase = await getPurchaseContext('/bundles/pack', NOW);
    expect(purchase).toEqual(expect.objectContaining({ kind: 'bundle', detail: 'ชุดคอร์ส 4 คอร์ส', promotionName: 'โปรธันวาคม' }));
    expect(purchase?.priceFormatted).toContain('2,990');
    expect(purchase?.compareFormatted).toContain('8,180');
    expect(purchase?.coverUrls).toHaveLength(4);
  });
});
