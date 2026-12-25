// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Link from 'next/link';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CourseDetailClient, {
  CourseDetailProvider,
  CoursePurchaseUpsellGate,
} from '@/components/course/CourseDetailClient';
import CourseLessonList from '@/components/course/CourseLessonList';
import CourseReviews from '@/components/course/CourseReviews';
import CourseSectionNav from '@/components/course/CourseSectionNav';
import StudioProofSection from '@/components/home/StudioProofSection';
import MobileActionBar from '@/components/layout/MobileActionBar';
import SaleHero from '@/components/sale/SaleHero';
import SalePack from '@/components/sale/SalePack';
import SaleProof from '@/components/sale/SaleProof';
import type { PublishedBundleDetail } from '@/lib/bundles/bundle-detail';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { describeSaleBundle } from '@/lib/sale/sale-offer';

const routerPush = vi.hoisted(() => vi.fn());
const routerReplace = vi.hoisted(() => vi.fn());
const routerRefresh = vi.hoisted(() => vi.fn());
const navState = vi.hoisted(() => ({
  pathname: '/courses/typescript',
  query: '',
}));
const sessionState = vi.hoisted(() => ({
  data: null as { user: { id: string }; expires: string } | null,
  status: 'unauthenticated' as 'authenticated' | 'unauthenticated' | 'loading',
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navState.pathname,
  useRouter: () => ({ push: routerPush, replace: routerReplace, refresh: routerRefresh }),
  useSearchParams: () => new URLSearchParams(navState.query),
}));

vi.mock('@/lib/auth-client', () => ({
  useSession: () => sessionState,
}));

const readSource = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

beforeEach(() => {
  navState.pathname = '/courses/typescript';
  navState.query = '';
  sessionState.data = null;
  sessionState.status = 'unauthenticated';
  routerPush.mockReset();
  routerReplace.mockReset();
  routerRefresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('W1.2 storefront visual and layout fixes', () => {
  describe('CourseReviews 0-review desktop collapse, sort hiding, and SSR stats', () => {
    it('renders full-width without sort dropdown or skeleton flash when initialStats has 0 reviews', () => {
      // Keep fetch pending to prove SSR stats prevent the initial skeleton flash.
      vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>(() => {}));

      const { container } = render(
        <CourseReviews
          courseSlug="typescript"
          isEnrolled={false}
          initialStats={{ avgRating: 0, totalReviews: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } }}
        />,
      );

      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.className).not.toContain('lg:grid-cols-[13rem_minmax(0,1fr)]');
      expect(screen.queryByRole('combobox', { name: 'เรียงรีวิว' })).toBeNull();
      expect(screen.queryByRole('status', { name: 'กำลังโหลดรีวิว' })).toBeNull();
      expect(screen.getByText('ยังไม่มีรีวิว')).toBeTruthy();
    });

    it('applies the 2-column layout and renders SSR stats immediately when initialStats has reviews', () => {
      vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>(() => {}));

      const { container } = render(
        <CourseReviews
          courseSlug="typescript"
          initialStats={{
            avgRating: 4.6,
            totalReviews: 5,
            distribution: { 5: 4, 4: 1, 3: 0, 2: 0, 1: 0 },
          }}
        />,
      );

      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.className).toContain('lg:grid-cols-[13rem_minmax(0,1fr)]');
      expect(screen.getByText('4.6')).toBeTruthy();
      expect(screen.getByText('จาก 5 รีวิว')).toBeTruthy();
      expect(screen.getByRole('combobox', { name: 'เรียงรีวิว' })).toBeTruthy();
    });

    it('reads enrollment from CourseDetailProvider when isEnrolled prop is omitted', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            reviews: [],
            stats: { avgRating: 0, totalReviews: 0, distribution: {} },
            pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
          }),
          { status: 200 },
        ),
      );

      render(
        <CourseDetailProvider initialStatus="enrolled">
          <CourseReviews
            courseSlug="typescript"
            initialStats={{ avgRating: 0, totalReviews: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } }}
          />
        </CourseDetailProvider>,
      );

      expect(screen.getByRole('button', { name: 'เขียนรีวิว' })).toBeTruthy();
      await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    });
  });

  describe('Accurate rating stars and SaleHero typography/shadow tokens', () => {
    it('fills only stars matching Math.round(averageRating) in SaleHero and uses text-display + --academy-shadow-card', () => {
      const { container } = render(
        <SaleHero
          name="โปรเดือนธันวาคม"
          label="ลด 50% ทุกคอร์ส"
          endsAt={null}
          lead="เรียนเขียนเว็บจากพื้นฐาน"
          bundle={null}
          bundleLine={null}
          covers={[{ slug: 'html-css', title: 'HTML CSS', thumbnailUrl: null }]}
          rating={{ averageRating: 3.4, reviewCount: 10 }}
        />,
      );

      const ratingItem = screen.getByText(/3\.4 จาก 10 รีวิวที่ยืนยันแล้ว/).closest('li') as HTMLElement;
      const starSvgs = Array.from(ratingItem.querySelectorAll('svg'));
      expect(starSvgs).toHaveLength(5);
      expect(starSvgs.filter((svg) => svg.getAttribute('fill') === 'currentColor')).toHaveLength(3);
      expect(starSvgs.filter((svg) => svg.getAttribute('fill') === 'none')).toHaveLength(2);

      const heading = screen.getByRole('heading', { level: 1 });
      expect(heading.className).toContain('text-display');
      expect(container.innerHTML).toContain('shadow-[var(--academy-shadow-card)]');
    });

    it('fills all 5 stars when averageRating rounds to 5 and wires accurate stars on the course page', () => {
      render(
        <SaleHero
          name="โปรเดือนธันวาคม"
          label="ลด 50% ทุกคอร์ส"
          endsAt={null}
          lead="เรียนเขียนเว็บจากพื้นฐาน"
          bundle={null}
          bundleLine={null}
          covers={[]}
          rating={{ averageRating: 4.8, reviewCount: 18 }}
        />,
      );

      const ratingItem = screen.getByText(/4\.8 จาก 18 รีวิวที่ยืนยันแล้ว/).closest('li') as HTMLElement;
      const starSvgs = Array.from(ratingItem.querySelectorAll('svg'));
      expect(starSvgs).toHaveLength(5);
      expect(starSvgs.filter((svg) => svg.getAttribute('fill') === 'currentColor')).toHaveLength(5);

      const coursePage = readSource('src/app/courses/[slug]/page.tsx');
      expect(coursePage).toContain('star <= Math.round(verifiedReview.average)');
      expect(coursePage).toContain('initialStats={course.reviewStats}');
    });
  });

  describe('SalePack unavailable state WCAG AA surface contrast', () => {
    it('wraps the unavailable Empty state inside bg-navy-raised with opaque light card tokens', () => {
      const decisionFacts = deriveBundleDecisionFacts(
        {
          slug: 'frontend-pack',
          price: 2990,
          courses: [
            { id: 'c1', title: 'HTML CSS', slug: 'html-css', orderIndex: 0, regularPrice: 1990, lessonCount: 10 },
            { id: 'c2', title: 'React Next', slug: 'react-next', orderIndex: 1, regularPrice: 2490, lessonCount: 0 },
          ],
        },
        { now: new Date('2026-12-01T05:00:00Z') },
      );

      const bundle: PublishedBundleDetail = {
        id: 'b1',
        title: 'Frontend Pack',
        slug: 'frontend-pack',
        description: null,
        thumbnailUrl: null,
        price: '2990',
        status: 'published',
        createdAt: new Date('2026-11-01T00:00:00Z'),
        updatedAt: new Date('2026-11-01T00:00:00Z'),
        courses: [
          {
            courseId: 'c1',
            orderIndex: 0,
            courseTitle: 'HTML CSS',
            courseSlug: 'html-css',
            courseDescription: null,
            courseThumbnail: null,
            coursePrice: '1990',
            coursePromoPrice: null,
            coursePromoStartsAt: null,
            coursePromoEndsAt: null,
            courseStatus: 'published',
            courseInstructorName: null,
            courseLessonCount: 10,
            courseDurationSeconds: 3600,
            coursePreviewCount: 2,
            courseAverageRating: null,
            courseReviewCount: 0,
          },
          {
            courseId: 'c2',
            orderIndex: 1,
            courseTitle: 'React Next',
            courseSlug: 'react-next',
            courseDescription: null,
            courseThumbnail: null,
            coursePrice: '2490',
            coursePromoPrice: null,
            coursePromoStartsAt: null,
            coursePromoEndsAt: null,
            courseStatus: 'published',
            courseInstructorName: null,
            courseLessonCount: 0,
            courseDurationSeconds: 0,
            coursePreviewCount: 0,
            courseAverageRating: null,
            courseReviewCount: 0,
          },
        ],
      };

      const offer = describeSaleBundle({ title: bundle.title, decisionFacts }, 2);

      const { container } = render(
        <SalePack offer={offer} bundle={bundle} decisionFacts={decisionFacts} />,
      );

      expect(screen.getByText('ชุดคอร์สนี้กำลังเตรียมเนื้อหา')).toBeTruthy();
      const empty = container.querySelector('[data-slot="empty"]') as HTMLElement;
      expect(empty).toBeTruthy();
      const contrastWrapper = empty.closest('[class*="[&_[data-slot=empty]]:bg-card"]') as HTMLElement | null;
      expect(contrastWrapper).not.toBeNull();
      expect(contrastWrapper!.className).toContain('[&_[data-slot=empty]]:text-card-foreground');
    });
  });

  describe('CourseSectionNav honors ADR 0022:20', () => {
    it('does not apply sticky positioning to the table of contents navigation', () => {
      render(
        <CourseSectionNav
          items={[
            { id: 'course-overview', label: 'สิ่งที่ได้เรียน' },
            { id: 'course-curriculum', label: 'บทเรียน', count: 24 },
          ]}
        />,
      );

      const nav = screen.getByRole('navigation', { name: 'ส่วนต่าง ๆ ของคอร์ส' });
      expect(nav.className).not.toMatch(/\bsticky\b/);
      expect(nav.className).not.toContain('top-18');
      expect(nav.className).not.toContain('z-30');
    });
  });

  describe('Course Detail sticky card bounds, pending enrollment state, and upsell visibility', () => {
    const paidFacts = deriveCourseDecisionFacts(
      {
        slug: 'html-css',
        regularPrice: 2500,
        promotion: { price: 1250, startsAt: null, endsAt: new Date('2026-12-31T16:59:59.000Z') },
        lessonCount: 40,
        knownDurationSeconds: 14_400,
        freePreviewCount: 3,
      },
      { now: new Date('2026-12-01T05:00:00Z') },
    );

    it('renders a neutral pending state without flashing sales price or bundle upsell while signed-in check is pending, then hides upsell when enrolled', async () => {
      sessionState.data = { user: { id: 'member-1' }, expires: '2099-01-01' };
      sessionState.status = 'authenticated';

      let resolveCheck!: (value: unknown) => void;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(
          () => new Promise((resolve) => {
            resolveCheck = (body) => resolve({ ok: true, json: () => Promise.resolve(body) });
          }),
        ),
      );

      render(
        <CourseDetailProvider>
          <CourseDetailClient
            courseId="course-1"
            courseSlug="html-css"
            decisionFacts={paidFacts}
            previewLessonHref="/courses/html-css/learn/l1"
            renderMode="button"
          />
          <CoursePurchaseUpsellGate>
            <Link href="/bundles/pack">หรือเรียนครบ 4 คอร์ส</Link>
          </CoursePurchaseUpsellGate>
        </CourseDetailProvider>,
      );

      expect(screen.getByText('กำลังตรวจสอบสิทธิ์การเรียนของคุณ')).toBeTruthy();
      expect(screen.queryByText('฿1,250')).toBeNull();
      expect(screen.queryByText('ราคาช่วงโปรโมชัน')).toBeNull();
      expect(screen.queryByRole('link', { name: 'หรือเรียนครบ 4 คอร์ส' })).toBeNull();

      resolveCheck({ enrolled: true, authenticated: true, learning: null });

      expect(await screen.findByText('คุณมีสิทธิ์เรียนคอร์สนี้แล้ว')).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'หรือเรียนครบ 4 คอร์ส' })).toBeNull();
    });

    it('reveals sales price and bundle upsell once a signed-in member is confirmed not-enrolled', async () => {
      sessionState.data = { user: { id: 'member-2' }, expires: '2099-01-01' };
      sessionState.status = 'authenticated';

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({ enrolled: false, authenticated: true, learning: null }),
        }),
      );

      render(
        <CourseDetailProvider>
          <CourseDetailClient
            courseId="course-1"
            courseSlug="html-css"
            decisionFacts={paidFacts}
            previewLessonHref="/courses/html-css/learn/l1"
            renderMode="button"
          />
          <CoursePurchaseUpsellGate>
            <Link href="/bundles/pack">หรือเรียนครบ 4 คอร์ส</Link>
          </CoursePurchaseUpsellGate>
        </CourseDetailProvider>,
      );

      expect(await screen.findByText('฿1,250')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'หรือเรียนครบ 4 คอร์ส' })).toBeTruthy();
    });

    it('bounds the desktop sticky purchase card height so it does not clip on 768px/900px laptops', () => {
      const coursePage = readSource('src/app/courses/[slug]/page.tsx');
      expect(coursePage).toContain('lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto');
      expect(coursePage).toContain('<CoursePurchaseUpsellGate>');
    });
  });

  describe('CourseLessonList guest locked-lesson modal and multi-chapter expand/collapse toggle', () => {
    const multiChapterLessons = [
      { id: 'l1', title: 'บทนำ', videoDuration: 60, isFreePreview: true, sectionId: 's1', sectionTitle: 'หมวด 1' },
      { id: 'l2', title: 'บทที่ล็อก 1', videoDuration: 120, isFreePreview: false, sectionId: 's1', sectionTitle: 'หมวด 1' },
      { id: 'l3', title: 'บทที่ล็อก 2', videoDuration: 180, isFreePreview: false, sectionId: 's2', sectionTitle: 'หมวด 2' },
    ];

    it('opens the helpful enrollment modal for unauthenticated guests tapping a locked lesson instead of redirecting to /login', async () => {
      const user = userEvent.setup();
      render(
        <CourseLessonList
          lessons={multiChapterLessons}
          courseSlug="react"
          courseId="course-1"
        />,
      );

      await user.click(screen.getByRole('button', { name: /บทที่ล็อก 1 .*ต้องลงทะเบียนเรียนก่อน$/ }));

      expect(routerPush).not.toHaveBeenCalled();
      const action = screen.getByRole('link', { name: 'ดูราคาและวิธีเข้าเรียน' });
      expect(action.getAttribute('href')).toBe('#course-action');
      expect(screen.getByRole('button', { name: 'ยังไม่ตอนนี้' })).toBeTruthy();
    });

    it('toggles expanding and collapsing all chapters when a course has multiple chapters', async () => {
      const user = userEvent.setup();
      render(
        <CourseLessonList
          lessons={multiChapterLessons}
          courseSlug="react"
          courseId="course-1"
        />,
      );

      // Initially only chapter 1 is open (2 lessons visible).
      expect(screen.getAllByRole('listitem')).toHaveLength(2);
      const toggleAll = screen.getByRole('button', { name: 'ขยายทุกหมวด' });
      expect(toggleAll.getAttribute('aria-expanded')).toBe('false');

      await user.click(toggleAll);
      expect(screen.getAllByRole('listitem')).toHaveLength(3);
      expect(screen.getByRole('button', { name: 'ย่อทุกหมวด' }).getAttribute('aria-expanded')).toBe('true');

      await user.click(screen.getByRole('button', { name: 'ย่อทุกหมวด' }));
      expect(screen.queryAllByRole('listitem')).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'ขยายทุกหมวด' }).getAttribute('aria-expanded')).toBe('false');
    });

    it('does not render Expand/Collapse All when a course only has one chapter', () => {
      render(
        <CourseLessonList
          lessons={[
            { id: 'l1', title: 'บท 1', videoDuration: 60, isFreePreview: true, sectionId: 's1', sectionTitle: 'หมวดเดียว' },
            { id: 'l2', title: 'บท 2', videoDuration: 60, isFreePreview: false, sectionId: 's1', sectionTitle: 'หมวดเดียว' },
          ]}
          courseSlug="react"
          courseId="course-1"
        />,
      );

      expect(screen.queryByRole('button', { name: /ทุกหมวด/ })).toBeNull();
    });
  });

  describe('MobileActionBar footer clearance and placement', () => {
    it('uses bg-muted bottom clearance and places MobileActionBar after Footer on all 4 pages', async () => {
      const { container } = render(
        <MobileActionBar
          targetId="course-action"
          summary="฿1,490"
          actionLabel="ซื้อคอร์สนี้"
          href="#course-action"
          hiddenFrom="lg"
        />,
      );

      const spacer = container.querySelector('[aria-hidden="true"]') as HTMLElement;
      expect(spacer.className).toContain('h-24');
      expect(spacer.className).toContain('bg-muted');
      expect(spacer.className).toContain('lg:hidden');

      const bar = container.querySelector('section[aria-label="ทางลัดไปส่วนสมัครเรียน"]') as HTMLElement;
      await waitFor(() => expect(bar.getAttribute('aria-hidden')).toBe('false'));
      expect(bar.className).toContain('z-30');

      const pages = [
        ['src/app/page.tsx', '<MobileActionBar'],
        ['src/app/sale/page.tsx', '<MobileActionBar'],
        ['src/app/courses/[slug]/page.tsx', 'renderMode="mobile-bar"'],
        ['src/app/bundles/[slug]/(detail)/page.tsx', '<MobileActionBar'],
      ] as const;

      for (const [path, marker] of pages) {
        const source = readSource(path);
        const footerIndex = source.lastIndexOf('<Footer />');
        const barIndex = source.lastIndexOf(marker);
        expect(footerIndex, `${path} renders Footer`).toBeGreaterThan(-1);
        expect(barIndex, `${path} renders MobileActionBar after Footer`).toBeGreaterThan(footerIndex);
      }
    });
  });

  describe('StudioProofSection and SaleProof mobile stat grid responsiveness', () => {
    it('uses grid-cols-2 sm:grid-cols-3 with balanced 3rd-item span in StudioProofSection', () => {
      const { container } = render(
        <StudioProofSection rating={{ averageRating: 4.9, reviewCount: 24 }} />,
      );

      const dl = container.querySelector('dl') as HTMLElement;
      expect(dl.className).toContain('grid-cols-2');
      expect(dl.className).toContain('sm:grid-cols-3');
      expect(dl.className).not.toMatch(/(?:^|\s)grid-cols-3(?:\s|$)/);

      const statItems = Array.from(dl.children) as HTMLElement[];
      expect(statItems).toHaveLength(3);
      expect(statItems[2].className).toContain('col-span-2');
      expect(statItems[2].className).toContain('sm:col-span-1');
    });

    it('uses grid-cols-2 sm:grid-cols-3 with balanced 3rd-item span in SaleProof', () => {
      const { container } = render(
        <SaleProof reviews={[]} rating={{ averageRating: 4.9, reviewCount: 24 }} />,
      );

      const ul = container.querySelector('ul') as HTMLElement;
      expect(ul.className).toContain('grid-cols-2');
      expect(ul.className).toContain('sm:grid-cols-3');
      expect(ul.className).not.toMatch(/(?:^|\s)grid-cols-3(?:\s|$)/);

      const statItems = Array.from(ul.children) as HTMLElement[];
      expect(statItems).toHaveLength(3);
      expect(statItems[2].className).toContain('col-span-2');
      expect(statItems[2].className).toContain('sm:col-span-1');
    });
  });
});
