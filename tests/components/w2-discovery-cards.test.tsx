// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import BundleCard from '@/components/bundle/BundleCard';
import BundleCourseRow from '@/components/bundle/BundleCourseRow';
import { BundleOwnershipProvider } from '@/components/bundle/BundleOwnership';
import {
  CourseCatalogActiveFilters,
  CourseCatalogQuickFilters,
  CourseCatalogSearch,
} from '@/components/course/CourseCatalogFilters';
import CourseFit from '@/components/course/CourseFit';
import HomeCourseRow from '@/components/home/HomeCourseRow';
import HomePartners from '@/components/home/HomePartners';
import HomeReviews from '@/components/home/HomeReviews';
import HomeSponsor from '@/components/home/HomeSponsor';
import SalePack from '@/components/sale/SalePack';
import ShareButtons from '@/components/sale/ShareButtons';
import BundleDetailPage from '@/app/bundles/[slug]/(detail)/page';
import type { PublishedBundleDetail } from '@/lib/bundles/bundle-detail';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import type { CourseCatalogQuery } from '@/lib/courses/catalog-query';
import type { HomeReview } from '@/lib/home/proof';
import { describeSaleBundle } from '@/lib/sale/sale-offer';

const bundleMocks = vi.hoisted(() => ({
  bundle: null as PublishedBundleDetail | null,
  ownedCourseIds: [] as string[],
  session: null as { user: { id: string; name?: string | null; email?: string | null; role?: string } } | null,
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  usePathname: () => '/bundles/web-pack',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: bundleMocks.session, status: bundleMocks.session ? 'authenticated' : 'unauthenticated' }),
}));

vi.mock('@/lib/auth', () => ({
  auth: async () => bundleMocks.session,
}));

vi.mock('@/lib/courses/site-promotion', () => ({
  getSitePromotion: async () => null,
}));

vi.mock('@/lib/bundles/bundle-detail', async () => {
  const actual = await vi.importActual<typeof import('@/lib/bundles/bundle-detail')>('@/lib/bundles/bundle-detail');
  return {
    ...actual,
    getPublishedBundleDetail: async () => bundleMocks.bundle,
  };
});

vi.mock('@/components/layout/Navbar', () => ({
  default: () => <header data-testid="navbar" />,
}));

vi.mock('@/components/layout/Footer', () => ({
  default: () => <footer data-testid="footer" />,
}));

vi.mock('@/components/layout/MobileActionBar', () => ({
  default: ({ summary, actionLabel }: { summary: string; actionLabel: string }) => (
    <div data-testid="mobile-action-bar">{`${summary} · ${actionLabel}`}</div>
  ),
}));

const readSource = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const NOW = new Date('2026-12-01T05:00:00.000Z');

const baseQuery = (overrides: Partial<CourseCatalogQuery> = {}): CourseCatalogQuery => ({
  search: '',
  price: 'all',
  tag: 'all',
  preview: 'all',
  sort: 'recommended',
  page: 1,
  ...overrides,
});

function makeBundleFixture(overrides: { secondLessonCount?: number } = {}): PublishedBundleDetail {
  return {
    id: 'bundle-1',
    title: 'Web Fullstack Pack',
    slug: 'web-pack',
    description: 'เส้นทางครบสำหรับการสร้างเว็บจริง',
    thumbnailUrl: null,
    price: '2990.00',
    status: 'published',
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-01T00:00:00.000Z'),
    courses: [
      {
        courseId: 'c1',
        orderIndex: 0,
        courseTitle: 'HTML CSS Masterful',
        courseSlug: 'html-css-masterful',
        courseDescription: 'พื้นฐานโครงสร้างเว็บ',
        courseThumbnail: null,
        coursePrice: '1990.00',
        coursePromoPrice: '1290.00',
        coursePromoStartsAt: null,
        coursePromoEndsAt: null,
        courseStatus: 'published',
        courseInstructorName: 'จารย์โอม',
        courseLessonCount: 24,
        courseDurationSeconds: 7200,
        coursePreviewCount: 3,
        courseAverageRating: '4.9',
        courseReviewCount: 12,
      },
      {
        courseId: 'c2',
        orderIndex: 1,
        courseTitle: 'JavaScript Mastery',
        courseSlug: 'javascript-mastery',
        courseDescription: 'เขียนโค้ดโต้ตอบบนเว็บ',
        courseThumbnail: null,
        coursePrice: '2490.00',
        coursePromoPrice: null,
        coursePromoStartsAt: null,
        coursePromoEndsAt: null,
        courseStatus: 'published',
        courseInstructorName: 'จารย์โอม',
        courseLessonCount: overrides.secondLessonCount ?? 30,
        courseDurationSeconds: 10800,
        coursePreviewCount: 2,
        courseAverageRating: '4.8',
        courseReviewCount: 8,
      },
    ],
  };
}

beforeEach(() => {
  bundleMocks.bundle = null;
  bundleMocks.ownedCourseIds = [];
  bundleMocks.session = null;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('W2.3a catalog discovery filters and search ergonomics', () => {
  it('exposes price and preview toggle pills that activate and toggle back off while keeping other facets', () => {
    render(
      <CourseCatalogQuickFilters
        query={baseQuery({ tag: 'react', sort: 'price-low', page: 3 })}
      />,
    );

    const group = screen.getByRole('group', { name: 'ตัวกรองราคาและบทเรียนทดลอง' });
    const freePill = within(group).getByRole('link', { name: 'ฟรี' });
    const paidPill = within(group).getByRole('link', { name: 'มีค่าใช้จ่าย' });
    const previewPill = within(group).getByRole('link', { name: 'มีบทเรียนทดลองฟรี' });

    expect(freePill.getAttribute('href')).toBe('/courses?price=free&tag=react&sort=price-low');
    expect(paidPill.getAttribute('href')).toBe('/courses?price=paid&tag=react&sort=price-low');
    expect(previewPill.getAttribute('href')).toBe('/courses?tag=react&preview=free&sort=price-low');
    expect(freePill.className).toContain('min-h-11');
    expect(paidPill.className).toContain('min-h-11');
    expect(previewPill.className).toContain('min-h-11');
    expect(freePill.hasAttribute('aria-current')).toBe(false);
    expect(previewPill.hasAttribute('aria-current')).toBe(false);

    cleanup();

    render(
      <CourseCatalogQuickFilters
        query={baseQuery({ price: 'free', preview: 'free', tag: 'react', search: 'hooks' })}
      />,
    );

    const activeFree = screen.getByRole('link', { name: 'ฟรี' });
    const activePreview = screen.getByRole('link', { name: 'มีบทเรียนทดลองฟรี' });
    expect(activeFree.getAttribute('aria-current')).toBe('true');
    expect(activeFree.getAttribute('href')).toBe('/courses?search=hooks&tag=react&preview=free');
    expect(activePreview.getAttribute('aria-current')).toBe('true');
    expect(activePreview.getAttribute('href')).toBe('/courses?search=hooks&price=free&tag=react');
  });

  it('renders visible search submit and conditional clear controls with 44px active removable chips', () => {
    const { rerender } = render(<CourseCatalogSearch query={baseQuery()} />);

    const submit = screen.getByRole('button', { name: 'ค้นหา' });
    expect(submit.getAttribute('type')).toBe('submit');
    expect(submit.getAttribute('data-variant')).toBe('secondary');
    expect(screen.queryByRole('link', { name: 'ล้างคำค้น' })).toBeNull();

    rerender(
      <CourseCatalogSearch
        query={baseQuery({ search: 'TypeScript', tag: 'react', price: 'paid', page: 2 })}
      />,
    );

    const clearLink = screen.getByRole('link', { name: 'ล้างคำค้น' });
    expect(clearLink.getAttribute('href')).toBe('/courses?price=paid&tag=react');

    render(
      <CourseCatalogActiveFilters
        query={baseQuery({ search: 'TypeScript', price: 'paid', preview: 'free' })}
      />,
    );

    for (const label of ['ลบคำค้น TypeScript', 'ลบตัวกรองราคา มีค่าใช้จ่าย', 'ลบตัวกรอง มีบทเรียนทดลองฟรี']) {
      expect(screen.getByRole('link', { name: label }).className).toContain('min-h-11');
    }
  });

  it('removes MainContent remounting, broadens search to title/summary/tags, alternates surfaces, and uses inverseOutline on /courses', () => {
    const source = readSource('src/app/courses/page.tsx');

    expect(source).not.toContain('<MainContent key={catalogHref}');
    expect(source).toContain('<MainContent className="bg-background">');
    expect(source).toContain("${courses.title} LIKE ${pattern} ESCAPE '\\\\'");
    expect(source).toContain("${courses.summary} LIKE ${pattern} ESCAPE '\\\\'");
    expect(source).toContain("t.name LIKE ${pattern} ESCAPE '\\\\'");
    expect(source).toContain('id="course-catalog" className="bg-muted');
    expect(source).toContain('variant="inverseOutline"');
  });
});

describe('W2.3a unified CourseCard facts, mobile HomeCourseRow pricing, and linked SalePack', () => {
  it('keeps HomeCourseRow prices visible on mobile without hiding below sm:', () => {
    const discountedFacts = deriveCourseDecisionFacts(
      {
        slug: 'git-essentials',
        regularPrice: 1200,
        promotion: { price: 790 },
        lessonCount: 14,
        knownDurationSeconds: 5400,
        freePreviewCount: 2,
      },
      { now: NOW },
    );

    render(
      <HomeCourseRow
        title="Git & GitHub Essentials"
        slug="git-essentials"
        thumbnailUrl={null}
        decisionFacts={discountedFacts}
      />,
    );

    const priceEl = screen.getByText('฿790');
    expect(priceEl.className).not.toMatch(/(?:^|\s)hidden(?:\s|$)/);
    expect(screen.getByText('฿1,200')).toBeTruthy();

    cleanup();

    const freeFacts = deriveCourseDecisionFacts(
      { slug: 'free-course', regularPrice: 0, lessonCount: 5 },
      { now: NOW },
    );
    render(
      <HomeCourseRow
        title="Free Intro"
        slug="free-course"
        thumbnailUrl={null}
        decisionFacts={freeFacts}
      />,
    );
    const freeEl = screen.getByText('ฟรี');
    expect(freeEl.className).not.toMatch(/(?:^|\s)hidden(?:\s|$)/);
  });

  it('links each SalePack course row to /courses/[slug] so buyers can inspect syllabi', () => {
    const bundle = makeBundleFixture();
    const decisionFacts = deriveBundleDecisionFacts(
      {
        slug: bundle.slug,
        price: bundle.price,
        courses: bundle.courses.map((course) => ({
          id: course.courseId,
          title: course.courseTitle,
          slug: course.courseSlug,
          orderIndex: course.orderIndex,
          regularPrice: course.coursePrice,
          promotion: course.coursePromoPrice ? { price: course.coursePromoPrice } : null,
          lessonCount: course.courseLessonCount,
          knownDurationSeconds: course.courseDurationSeconds,
          freePreviewCount: course.coursePreviewCount,
        })),
      },
      { now: NOW },
    );
    const offer = describeSaleBundle({ title: bundle.title, decisionFacts }, 2);

    render(<SalePack offer={offer} bundle={bundle} decisionFacts={decisionFacts} />);

    const htmlLink = screen.getByRole('link', { name: /HTML CSS Masterful/ });
    const jsLink = screen.getByRole('link', { name: /JavaScript Mastery/ });
    expect(htmlLink.getAttribute('href')).toBe('/courses/html-css-masterful');
    expect(jsLink.getAttribute('href')).toBe('/courses/javascript-mastery');
  });

  it('aligns Home and /sale CourseCard facts and suppresses redundant PromotionBar on /sale', () => {
    const homeSource = readSource('src/app/page.tsx');
    const salePageSource = readSource('src/app/sale/page.tsx');
    const saleCoursesSource = readSource('src/lib/sale/sale-courses.ts');

    expect(homeSource).toContain('verifiedReview:');
    expect(homeSource).toContain('freeLessonHref={');
    expect(homeSource).toContain('displayTopicName(tag.name)');
    // Keep Navbar outside Suspense so mobile menu clicks on `/` never race a Suspense swap.
    expect(homeSource).toContain('<Navbar promotion={promotion} />');
    expect(homeSource).not.toContain('HomeNavbar');
    expect(homeSource).toContain('HomeContinueLearningSlot');

    expect(salePageSource).toContain('<Navbar promotion={null}');
    expect(salePageSource).toContain('tags={course.tags}');
    expect(salePageSource).toContain('outcomes={course.outcomes}');
    expect(salePageSource).toContain('freeLessonHref={course.freeLessonHref}');

    expect(saleCoursesSource).toContain('learningOutcomes: courses.learningOutcomes');
    expect(saleCoursesSource).toContain('instructorName: users.name');
    expect(saleCoursesSource).toContain('displayTopicName(tag.name)');
    expect(saleCoursesSource).toContain('freeLessonHref:');
  });
});

describe('W2.3a Visual Restraint Rule #1, HomeReviews, CourseFit, hero tags, and Bundle polish', () => {
  it('downgrades non-primary bg-primary elements in HomeSponsor, BundleCard, and ShareButtons, and fixes surface tokens', async () => {
    render(<HomeSponsor flushTop />);
    const sponsorLink = screen.getByRole('link', { name: 'ดูบริการที่แนะนำ' });
    expect(sponsorLink.className).not.toContain('bg-primary');
    expect(screen.getByRole('button', { name: 'คัดลอกโค้ด' }).className).not.toContain('bg-primary');
    cleanup();

    const bundleFacts = deriveBundleDecisionFacts(
      {
        slug: 'web-pack',
        price: 1990,
        courses: [
          { id: 'c1', title: 'HTML CSS', slug: 'html-css', orderIndex: 0, regularPrice: 1200, lessonCount: 10 },
          { id: 'c2', title: 'JavaScript', slug: 'js', orderIndex: 1, regularPrice: 1500, lessonCount: 12 },
        ],
      },
      { now: NOW },
    );
    render(<BundleCard title="Web Pack" description="ครบทุกพื้นฐาน" decisionFacts={bundleFacts} />);
    const bundleBadge = screen.getByText('ชุดคอร์ส · 2 คอร์ส');
    expect(bundleBadge.getAttribute('data-variant')).toBe('secondary');
    expect(bundleBadge.className).not.toContain('bg-primary');
    cleanup();

    const shareSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: shareSpy });
    render(<ShareButtons url="https://milerdev.com/sale" text="โปรธันวาคม" />);
    const nativeShareButton = await screen.findByRole('button', { name: 'แชร์' });
    expect(nativeShareButton.getAttribute('data-variant')).toBe('secondary');
    expect(nativeShareButton.className).not.toContain('bg-primary');
    Reflect.deleteProperty(navigator, 'share');
    cleanup();

    const { container: partnersContainer } = render(<HomePartners />);
    const partnersSection = partnersContainer.querySelector('[data-home-section="partners"]') as HTMLElement;
    expect(partnersSection.className).toContain('bg-background');
    expect(partnersSection.className).not.toContain('bg-muted');
    cleanup();

    const { container: rowContainer } = render(
      <BundleOwnershipProvider bundleId="bundle-1" courses={bundleFacts.courses} bundleFormatted="฿2,990">
        <BundleCourseRow
          course={bundleFacts.courses[0]!}
          description="พื้นฐานเว็บ"
          thumbnailUrl={null}
          position={1}
        />
      </BundleOwnershipProvider>,
    );
    const indexBadge = within(rowContainer).getByText('01');
    expect(indexBadge.className).toContain('bg-navy/85');
    expect(indexBadge.className).toContain('text-navy-foreground');
    expect(indexBadge.className).not.toContain('bg-slate-950');
  });

  it('links HomeReviews cards to /courses/[slug]#course-reviews and enables smooth horizontal scroll + prev/next controls when paused', async () => {
    const user = userEvent.setup();
    const scrollBy = vi.fn();
    Element.prototype.scrollBy = scrollBy;

    const reviews: HomeReview[] = [
      { id: 'r1', rating: 5, comment: 'อธิบายละเอียดมาก', reviewerName: 'กิตติ', courseTitle: 'HTML CSS Masterful', courseSlug: 'html-css-masterful' },
      { id: 'r2', rating: 5, comment: 'เอาไปใช้ทำงานได้จริง', reviewerName: 'พลอย', courseTitle: 'JavaScript Mastery', courseSlug: 'javascript-mastery' },
    ];

    const { container } = render(<HomeReviews reviews={reviews} summary={{ averageRating: 5, reviewCount: 2 }} />);

    const reviewLinks = within(screen.getByRole('list', { name: 'รีวิวจากผู้เรียน' })).getAllByRole('link');
    expect(reviewLinks.map((item) => item.getAttribute('href'))).toEqual([
      '/courses/html-css-masterful#course-reviews',
      '/courses/javascript-mastery#course-reviews',
    ]);

    const nextButton = screen.getByRole('button', { name: 'รีวิวถัดไป' });
    const prevButton = screen.getByRole('button', { name: 'รีวิวก่อนหน้า' });
    expect(prevButton).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'หยุดเลื่อนรีวิว' }));
    const scroller = container.querySelector('[data-paused="true"]') as HTMLElement;
    expect(scroller.className).toContain('overflow-x-auto');
    expect(scroller.className).toContain('scroll-smooth');
    expect(scroller.className).toContain('[mask-image:none]');

    await user.click(nextButton);
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }));
    expect(scrollBy.mock.calls[0][0].left).toBeGreaterThan(0);

    await user.click(prevButton);
    expect(scrollBy.mock.calls[1][0].left).toBeLessThan(0);
  });

  it('separates odd CourseFit outcomes from a dedicated balanced 2-column dark navy row', () => {
    render(
      <CourseFit
        content={{
          learningOutcomes: ['ข้อ 1', 'ข้อ 2', 'ข้อ 3'],
          targetAudience: ['มือใหม่เขียนเว็บ'],
          prerequisites: ['ใช้งานคอมพิวเตอร์พื้นฐานได้'],
          prerequisiteCourse: null,
        }}
      />,
    );

    const outcomesList = screen.getByRole('list', { name: 'สิ่งที่คุณจะได้เรียนรู้' });
    const fitRowList = screen.getByRole('list', { name: 'ความเหมาะสมและพื้นฐานก่อนเรียน' });

    expect(outcomesList.children).toHaveLength(3);
    expect(outcomesList.className).toContain('sm:grid-cols-2');
    expect(fitRowList.children).toHaveLength(2);
    expect(fitRowList.className).toContain('sm:grid-cols-2');
    expect(within(fitRowList).getByRole('heading', { level: 3, name: 'เหมาะกับ' })).toBeTruthy();
    expect(within(fitRowList).getByRole('heading', { level: 3, name: 'ควรรู้ก่อนเรียน' })).toBeTruthy();
  });

  it('renders clickable topic tag pills in course hero even when a cover photo exists', () => {
    const coursePageSource = readSource('src/app/courses/[slug]/page.tsx');

    expect(coursePageSource).toContain('aria-label="หัวข้อของคอร์ส"');
    expect(coursePageSource).toContain('/courses?tag=${encodeURIComponent(tag.slug)}');
    expect(coursePageSource).toContain('displayTopicName(tag.name)');
  });

  it('renders a clean enrolled state without purchase price framing on completed bundles, while keeping price framing for non-owned bundles', async () => {
    const fixture = makeBundleFixture();
    bundleMocks.bundle = fixture;
    bundleMocks.session = { user: { id: 'learner-1', name: 'Learner', email: 'learner@example.com', role: 'student' } };
    bundleMocks.ownedCourseIds = ['c1', 'c2'];
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ownedCourseIds: bundleMocks.ownedCourseIds })));

    const completedPage = await BundleDetailPage({ params: Promise.resolve({ slug: 'web-pack' }) });
    render(completedPage);

    const completedAside = await screen.findByRole('complementary', { name: 'สถานะสิทธิ์เรียนชุดคอร์ส' });
    expect(within(completedAside).getByText('คุณมีสิทธิ์เรียนชุดนี้ครบแล้ว')).toBeTruthy();
    expect(within(completedAside).getByRole('link', { name: 'ไปการเรียนของฉัน' }).getAttribute('href')).toBe('/dashboard');
    expect(within(completedAside).queryByText('฿2,990')).toBeNull();
    expect(within(completedAside).queryByText(/ตรวจสอบคอร์สและยอดชำระก่อนยืนยัน/)).toBeNull();

    cleanup();

    bundleMocks.ownedCourseIds = [];
    const unownedPage = await BundleDetailPage({ params: Promise.resolve({ slug: 'web-pack' }) });
    render(unownedPage);

    const purchaseAside = screen.getByRole('complementary', { name: 'สรุปและการลงทะเบียนชุดคอร์ส' });
    expect(await within(purchaseAside).findByRole('button', { name: /ซื้อชุดคอร์ส/ })).toBeTruthy();
    expect(within(purchaseAside).getByText('฿2,990')).toBeTruthy();
    expect(within(purchaseAside).getByText(/ตรวจสอบคอร์สและยอดชำระก่อนยืนยัน/)).toBeTruthy();
  });
});
