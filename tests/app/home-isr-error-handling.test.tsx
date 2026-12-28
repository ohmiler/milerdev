import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  logError: vi.fn(),
  dbSelect: vi.fn(),
  getFreeLessons: vi.fn(),
  getReviews: vi.fn(),
  getReviewSummary: vi.fn(),
  getPromotion: vi.fn(),
  getBundles: vi.fn(),
}));

vi.mock('next/font/google', () => ({ Montserrat: () => ({ className: 'slogan-font' }) }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => ({ db: { select: mocks.dbSelect } }));
vi.mock('@/lib/home/free-lesson', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/home/free-lesson')>();
  return { ...actual, getPublishedHomeFreePreviewLessons: mocks.getFreeLessons };
});
vi.mock('@/lib/home/proof', () => ({
  getHomeReviewCarousel: mocks.getReviews,
  getHomeReviewSummary: mocks.getReviewSummary,
}));
vi.mock('@/lib/courses/site-promotion', () => ({ getSitePromotion: mocks.getPromotion }));
vi.mock('@/lib/bundles/published-bundles', () => ({ getPublishedBundles: mocks.getBundles }));
vi.mock('@/components/layout/Navbar', () => ({ default: () => <div data-layout="navbar" /> }));
vi.mock('@/components/layout/Footer', () => ({ default: () => <div data-layout="footer" /> }));
vi.mock('@/components/home/HomeContinueLearningSlot', () => ({
  default: () => null,
  HomeContinueLearningProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useHomeContinueLearning: () => false,
}));

import HomePage from '@/app/page';

function mockSubqueryAndCourseQuery({ failCourses }: { failCourses: boolean }) {
  const subquery = {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        groupBy: vi.fn().mockReturnValue({
          as: vi.fn().mockReturnValue({ courseId: 'c', lessonCount: 'lc', totalDurationSeconds: 'td', freePreviewCount: 'fp', averageRating: 'ar', reviewCount: 'rc' }),
        }),
      }),
      groupBy: vi.fn().mockReturnValue({
        as: vi.fn().mockReturnValue({ courseId: 'c', lessonCount: 'lc', totalDurationSeconds: 'td', freePreviewCount: 'fp' }),
      }),
    }),
  };

  const courseRow = {
    id: 'c-1',
    title: 'TypeScript สำหรับงานจริง',
    slug: 'typescript-real',
    summary: 'สรุปคอร์ส',
    description: null,
    thumbnailUrl: null,
    learningOutcomes: ['เข้าใจ Type System'],
    price: '1290.00',
    promoPrice: null,
    promoStartsAt: null,
    promoEndsAt: null,
    status: 'published',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    instructorName: 'จารย์โอม',
    lessonCount: 10,
    totalDurationSeconds: 3600,
    freePreviewCount: 1,
    averageRating: null,
    reviewCount: 0,
  };

  const coursesQuery = {
    from: vi.fn().mockReturnValue({
      leftJoin: vi.fn().mockReturnValue({
        leftJoin: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              orderBy: vi.fn().mockReturnValue({
                limit: failCourses
                  ? vi.fn().mockRejectedValue(new Error('D1_TRANSIENT_ERROR'))
                  : vi.fn().mockResolvedValue([courseRow]),
              }),
            }),
          }),
        }),
      }),
    }),
  };

  const tagsQuery = {
    from: vi.fn().mockReturnValue({
      innerJoin: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    }),
  };

  mocks.dbSelect
    .mockReturnValueOnce(subquery)
    .mockReturnValueOnce(subquery)
    .mockReturnValueOnce(coursesQuery)
    .mockReturnValueOnce(tagsQuery);
}

describe('Home ISR error handling (FE-009)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    mocks.getFreeLessons.mockResolvedValue([]);
    mocks.getReviews.mockResolvedValue([]);
    mocks.getReviewSummary.mockResolvedValue(null);
    mocks.getPromotion.mockResolvedValue(null);
    mocks.getBundles.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('logs and rethrows primary catalog DB failures at runtime so ISR keeps stale cached HTML', async () => {
    mockSubqueryAndCourseQuery({ failCourses: true });

    await expect(HomePage()).rejects.toThrow('D1_TRANSIENT_ERROR');
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'home.courses_load_failed' },
    );
  });

  it('logs optional secondary section failures while still rendering published courses', async () => {
    mockSubqueryAndCourseQuery({ failCourses: false });
    mocks.getFreeLessons.mockRejectedValueOnce(new Error('free_err'));
    mocks.getReviews.mockRejectedValueOnce(new Error('rev_err'));
    mocks.getReviewSummary.mockRejectedValueOnce(new Error('sum_err'));
    mocks.getPromotion.mockRejectedValueOnce(new Error('promo_err'));
    mocks.getBundles.mockRejectedValueOnce(new Error('bundle_err'));

    const html = renderToStaticMarkup(await HomePage());
    expect(html).toContain('TypeScript สำหรับงานจริง');
    expect(html).not.toContain('กำลังเตรียมคอร์สชุดถัดไป');

    const actions = mocks.logError.mock.calls.map((call) => call[1]?.action);
    expect(actions).toEqual(expect.arrayContaining([
      'home.free_lessons_load_failed',
      'home.reviews_load_failed',
      'home.review_summary_load_failed',
      'home.promotion_load_failed',
      'home.bundles_load_failed',
    ]));
  });

  it('falls back to empty catalog cleanly during next build phase without a database', async () => {
    vi.stubEnv('NEXT_PHASE', PHASE_PRODUCTION_BUILD);
    mockSubqueryAndCourseQuery({ failCourses: true });

    const html = renderToStaticMarkup(await HomePage());
    expect(html).toContain('กำลังเตรียมคอร์สชุดถัดไป');
    expect(mocks.logError).not.toHaveBeenCalled();
  });
});
