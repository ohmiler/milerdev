// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const routerMock = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => routerMock,
  usePathname: () => '/courses',
}));
vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

import { metadata as aboutMetadata } from '@/app/about/page';
import { metadata as contactMetadata } from '@/app/contact/layout';
import { metadata as coursesMetadata } from '@/app/courses/layout';
import { FAQ_CATEGORIES } from '@/app/faq/faq-data';
import { metadata as faqMetadata } from '@/app/faq/layout';
import GlobalError from '@/app/global-error';
import { metadata as hostingerMetadata } from '@/app/hostinger/page';
import { metadata as notFoundMetadata } from '@/app/not-found';
import { metadata as privacyMetadata } from '@/app/privacy/page';
import { metadata as termsMetadata } from '@/app/terms/page';
import BundleEvidenceSummary from '@/components/bundle/BundleEvidenceSummary';
import ContactForm from '@/components/contact/ContactForm';
import { CourseCatalogSearch } from '@/components/course/CourseCatalogSearchForm';
import HomeReviews from '@/components/home/HomeReviews';
import SaleCountdown from '@/components/sale/SaleCountdown';
import ShareButtons from '@/components/sale/ShareButtons';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Breadcrumb, BreadcrumbEllipsis, BreadcrumbList } from '@/components/ui/breadcrumb';
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { formatCheckoutErrorMessage } from '@/lib/checkout-error-messages';

describe('PR 6: reduced motion, self-terminating timers, interactive flows, Thai a11y, and SEO', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('stops countdown timers completely once expired in SaleCountdown', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-01T12:00:00.000Z'));

    render(<SaleCountdown endsAt="2026-10-01T12:00:02.000Z" />);
    expect(vi.getTimerCount()).toBe(1);

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.getByText('โปรนี้จบแล้ว')).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('uses auto scroll under prefers-reduced-motion and wraps Previous from scrollLeft=0 in HomeReviews', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    const { container } = render(
      <HomeReviews
        summary={{ averageRating: 5, reviewCount: 2 }}
        reviews={[
          { id: 'r1', rating: 5, comment: 'ดีมาก', reviewerName: 'สมชาย', courseSlug: 'c1', courseTitle: 'คอร์ส 1' },
          { id: 'r2', rating: 5, comment: 'เข้าใจง่าย', reviewerName: 'สมหญิง', courseSlug: 'c2', courseTitle: 'คอร์ส 2' },
        ]}
      />,
    );

    const scroller = container.querySelector('[data-paused]') as HTMLDivElement;
    const scrollBySpy = vi.fn();
    const scrollToSpy = vi.fn();
    scroller.scrollBy = scrollBySpy;
    scroller.scrollTo = scrollToSpy;
    Object.defineProperty(scroller, 'scrollWidth', { value: 1200, configurable: true });
    Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true });
    Object.defineProperty(scroller, 'scrollLeft', { value: 0, writable: true, configurable: true });

    // Pause first so button acts synchronously on next press.
    fireEvent.click(screen.getByRole('button', { name: 'หยุดเลื่อนรีวิว' }));
    fireEvent.click(screen.getByRole('button', { name: 'รีวิวถัดไป' }));
    expect(scrollBySpy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));

    fireEvent.click(screen.getByRole('button', { name: 'รีวิวก่อนหน้า' }));
    expect(scrollToSpy).toHaveBeenCalledWith({ left: 800, behavior: 'auto' });
  });

  it('intercepts CourseCatalogSearch submit via router.push and renders destructive error copy pointing upward in ShareButtons', async () => {
    render(
      <>
        <CourseCatalogSearch query={{ search: '', price: 'all', tag: 'all', preview: 'all', sort: 'recommended', page: 1 }} />
        <ShareButtons url="https://milerdev.com/sale" text="โปรโมชัน" />
      </>,
    );

    const input = screen.getByRole('searchbox', { name: 'ค้นหาคอร์ส' });
    fireEvent.change(input, { target: { value: 'React' } });
    fireEvent.submit(input.closest('form')!);
    expect(routerMock.push).toHaveBeenCalledWith('/courses?search=React');

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'คัดลอกลิงก์' }));

    const status = await screen.findByText('คัดลอกไม่ได้ กรุณาคัดลอกลิงก์ด้านบน');
    expect(status.className).toContain('text-destructive');
  });

  it('associates ContactForm validation errors via aria-describedby and focuses the first invalid input', () => {
    render(<ContactForm />);
    fireEvent.click(screen.getByRole('button', { name: 'ส่งข้อความถึงทีม' }));

    const nameInput = screen.getByLabelText('ชื่อ');
    expect(document.activeElement).toBe(nameInput);
    expect(nameInput.getAttribute('aria-describedby')).toBe('contact-name-error');
    expect(document.getElementById('contact-name-error')?.textContent).toContain('อย่างน้อย 2 ตัวอักษร');
  });

  it('uses valid <dt>-before-<dd> order, non-assertive default Alert, Thai Pagination/Breadcrumb, and updated FAQ/checkout copy', () => {
    const { container } = render(
      <>
        <BundleEvidenceSummary evidence={{ courseCount: 3, totalLessons: 20, knownDurationSeconds: 7200, freePreviewCount: 2 }} />
        <Alert><AlertTitle>ข้อมูลทั่วไป</AlertTitle></Alert>
        <Alert variant="destructive"><AlertTitle>เกิดข้อผิดพลาด</AlertTitle></Alert>
        <Pagination>
          <PaginationContent>
            <PaginationItem><PaginationPrevious href="/courses?page=1" /></PaginationItem>
            <PaginationItem><PaginationEllipsis /></PaginationItem>
            <PaginationItem><PaginationNext href="/courses?page=3" /></PaginationItem>
          </PaginationContent>
        </Pagination>
        <Breadcrumb><BreadcrumbList><BreadcrumbEllipsis /></BreadcrumbList></Breadcrumb>
      </>,
    );

    const firstGroup = container.querySelector('dl > div');
    const tags = Array.from(firstGroup?.children ?? []).map((el) => el.tagName).filter((t) => t === 'DT' || t === 'DD');
    expect(tags).toEqual(['DT', 'DD']);

    const defaultAlert = screen.getByText('ข้อมูลทั่วไป').closest('[data-slot="alert"]');
    const destructiveAlert = screen.getByText('เกิดข้อผิดพลาด').closest('[data-slot="alert"]');
    expect(defaultAlert?.getAttribute('role')).toBeNull();
    expect(destructiveAlert?.getAttribute('role')).toBe('alert');

    expect(screen.getByRole('navigation', { name: 'การแบ่งหน้า' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'เส้นทางนำทาง' })).toBeTruthy();
    expect(container.textContent).toContain('หน้าเพิ่มเติม');
    expect(container.textContent).toContain('เพิ่มเติม');

    const passwordFaq = FAQ_CATEGORIES.flatMap((c) => c.items).find((item) => item.q.includes('เปลี่ยนอีเมลหรือรหัสผ่าน'));
    expect(passwordFaq?.a).toContain('บัญชีของฉัน');
    expect(passwordFaq?.a).not.toContain('ตั้งค่า');
    expect(formatCheckoutErrorMessage('course_not_available', 'fallback')).toContain('ลงทะเบียนเรียน');
  });

  it('preserves og:locale th_TH, summary_large_image, not-found metadata, and valid GlobalError <head><title>', () => {
    for (const meta of [aboutMetadata, contactMetadata, coursesMetadata, faqMetadata, privacyMetadata, termsMetadata, hostingerMetadata]) {
      expect(meta.openGraph).toMatchObject({ locale: 'th_TH', siteName: 'MilerDev' });
      expect(meta.twitter).toMatchObject({ card: 'summary_large_image' });
    }

    expect(notFoundMetadata.title).toBe('ไม่พบหน้าที่ต้องการ');
    expect(notFoundMetadata.robots).toEqual({ index: false, follow: false });

    const html = renderToStaticMarkup(<GlobalError error={new Error('boom')} />);
    expect(html).toContain('<head><title>เกิดข้อผิดพลาด | MilerDev</title></head>');
  });
});
