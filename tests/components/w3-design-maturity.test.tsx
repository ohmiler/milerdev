// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const sonnerSpy = vi.hoisted(() => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
  capturedToasterProps: null as Record<string, unknown> | null,
}));

const hostingerDeps = vi.hoisted(() => ({
  navbarProps: null as Record<string, unknown> | null,
  promotion: {
    label: 'ลดสูงสุด 30%',
    discountedCount: 2,
    endsAt: '2026-12-31T16:59:00.000Z',
    href: '/courses',
  },
}));

vi.mock('sonner', () => ({
  toast: sonnerSpy.toast,
  Toaster: (props: Record<string, unknown>) => {
    sonnerSpy.capturedToasterProps = props;
    const icons = props.icons as Record<string, ReactNode> | undefined;
    return (
      <div
        data-testid="sonner-toaster"
        data-theme={String(props.theme ?? '')}
        data-rich-colors={String(props.richColors ?? '')}
        aria-label={String(props.containerAriaLabel ?? '')}
        style={props.style as React.CSSProperties}
      >
        <span data-testid="sonner-loading-icon">{icons?.loading}</span>
      </div>
    );
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/components/layout/Navbar', () => ({
  default: (props: Record<string, unknown>) => {
    hostingerDeps.navbarProps = props;
    return <nav data-testid="mock-navbar" />;
  },
}));

vi.mock('@/lib/courses/site-promotion', () => ({
  getSitePromotion: async () => hostingerDeps.promotion,
}));

vi.mock('@/lib/navbar-session', () => ({
  readNavbarSession: async () => null,
}));

vi.mock('@/lib/courses/admin-lifecycle-client', () => ({
  transitionAdminCourse: vi.fn(),
}));

import AppError from '@/app/error';
import { FAQ_CATEGORIES } from '@/app/faq/faq-data';
import HostingerPage from '@/app/hostinger/page';
import AdminCoursesTable, { type Course as AdminCourse } from '@/components/admin/AdminCoursesTable';
import LegalDocument, { LegalSection } from '@/components/content/LegalDocument';
import CourseCard from '@/components/course/CourseCard';
import CourseInstructorCard from '@/components/course/CourseInstructorCard';
import FAQSearch from '@/components/faq/FAQSearch';
import Footer from '@/components/layout/Footer';
import StatusSurface from '@/components/status/StatusSurface';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { Toaster } from '@/components/ui/sonner';
import { ERROR_TOAST_LIFETIME_MS, showToast, TOAST_LIFETIME_MS, toastDurationFor } from '@/components/ui/Toast';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';

const readSource = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

function ConfirmDialogHarness({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setIsOpen(true)}>
        เปิดหน้าต่างยืนยัน
      </button>
      <ConfirmDialog
        isOpen={isOpen}
        title="ยืนยันการออกจากระบบ"
        message="คุณต้องการออกจากระบบใช่หรือไม่"
        confirmText="ออกจากระบบ"
        cancelText="ยกเลิก"
        returnFocusRef={triggerRef}
        onConfirm={() => {
          onConfirm();
          setIsOpen(false);
        }}
        onCancel={() => {
          onCancel();
          setIsOpen(false);
        }}
      />
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sonnerSpy.toast.success.mockClear();
  sonnerSpy.toast.error.mockClear();
  sonnerSpy.toast.info.mockClear();
  sonnerSpy.capturedToasterProps = null;
  hostingerDeps.navbarProps = null;
});

describe('W3.2a design system maturity, motion/toast, shell, and media hygiene', () => {
  describe('globals.css cascade, semantic surface tokens, and scoped overflow', () => {
    const globals = readSource('src/app/globals.css');

    it('keeps html, body, and heading base rules inside @layer base and scopes overflow-x off body', () => {
      const layerBaseStart = globals.indexOf('@layer base {');
      expect(layerBaseStart).toBeGreaterThan(-1);

      const beforeLayerBase = globals.slice(0, layerBaseStart);
      const layerBaseBlock = globals.slice(layerBaseStart);

      expect(beforeLayerBase).not.toMatch(/(?:^|\n)html\s*\{/);
      expect(beforeLayerBase).not.toMatch(/(?:^|\n)body\s*\{/);
      expect(beforeLayerBase).not.toMatch(/(?:^|\n)h1,\s*h2,\s*h3,\s*h4,\s*h5,\s*h6\s*\{/);

      expect(layerBaseBlock).toMatch(/html\s*\{[\s\S]*?overflow-x:\s*clip;/);
      const bodyRule = layerBaseBlock.match(/body\s*\{[^}]+\}/)?.[0] ?? '';
      expect(bodyRule).toContain('font-family: var(--font-body);');
      expect(bodyRule).not.toContain('overflow-x');
      expect(layerBaseBlock).toMatch(/h1,\s*h2,\s*h3,\s*h4,\s*h5,\s*h6\s*\{[\s\S]*?text-wrap:\s*balance;/);
    });

    it('exposes --text-body and semantic navy/destructive tokens, unifies dark theme, and prunes unused legacy vars', () => {
      const themeBlock = globals.match(/@theme inline\s*\{[^}]+\}/)?.[0] ?? '';
      expect(themeBlock).toContain('--text-body: var(--type-body);');
      expect(themeBlock).toContain('--text-body--line-height: var(--leading-thai);');
      expect(themeBlock).toContain('--color-navy-foreground: var(--navy-foreground);');
      expect(themeBlock).toContain('--color-navy-muted-foreground: var(--navy-muted-foreground);');
      expect(themeBlock).toContain('--color-navy-border: var(--navy-border);');
      expect(themeBlock).toContain('--color-destructive-foreground: var(--destructive-foreground);');

      // Single unified dark theme block (no separate contradictory `.dark {` rule).
      expect(globals).toMatch(/\.dark,\r?\n\[data-theme="dark"\] \{/);
      expect(globals).not.toMatch(/(?:^|\n)\.dark\s*\{/);
      expect(globals).toContain('--destructive-foreground: #ffffff;');
      expect(globals).toContain('--destructive-foreground: #2a0610;');

      // Strictly unreferenced legacy variables were pruned.
      for (const pruned of ['--gray-100:', '--gray-300:', '--shadow-md:', '--academy-canvas:', '--academy-navy:']) {
        expect(globals, pruned).not.toContain(pruned);
      }
    });
  });

  describe('ConfirmDialog Radix lifecycle and MilerDev-themed Toast/Sonner', () => {
    it('keeps Radix AlertDialog mounted across open/close transitions and restores trigger focus without double callbacks', async () => {
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      const onCancel = vi.fn();

      const confirmSource = readSource('src/components/ui/ConfirmDialog.tsx');
      expect(confirmSource).not.toMatch(/const descriptionId = useId\(\);\r?\n\s*if \(!isOpen\) return null;/);

      render(<ConfirmDialogHarness onConfirm={onConfirm} onCancel={onCancel} />);

      const trigger = screen.getByRole('button', { name: 'เปิดหน้าต่างยืนยัน' });
      expect(screen.queryByRole('alertdialog')).toBeNull();

      await user.click(trigger);
      const dialog = await screen.findByRole('alertdialog', { name: 'ยืนยันการออกจากระบบ' });
      expect(dialog.getAttribute('data-variant')).toBe('destructive');
      const media = dialog.querySelector('[data-slot="alert-dialog-media"]');
      expect(media?.className).toContain('bg-destructive-muted');
      expect(media?.className).toContain('text-destructive');

      await user.click(within(dialog).getByRole('button', { name: 'ยกเลิก' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();
      await waitFor(() => expect(document.activeElement).toBe(trigger));

      await user.click(trigger);
      const secondDialog = await screen.findByRole('alertdialog', { name: 'ยืนยันการออกจากระบบ' });
      await user.click(within(secondDialog).getByRole('button', { name: 'ออกจากระบบ' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('keeps error toasts visible for 5000ms while info/success stay at 3000ms and themes Sonner on MilerDev tokens', () => {
      expect(TOAST_LIFETIME_MS).toBe(3000);
      expect(ERROR_TOAST_LIFETIME_MS).toBe(5000);
      expect(toastDurationFor('info')).toBe(3000);
      expect(toastDurationFor('success')).toBe(3000);
      expect(toastDurationFor('error')).toBe(5000);

      showToast('บันทึกสำเร็จ', 'success');
      showToast('ข้อมูลเพิ่มเติม', 'info');
      showToast('ไม่สามารถบันทึกได้', 'error');

      expect(sonnerSpy.toast.success).toHaveBeenCalledWith('บันทึกสำเร็จ', { duration: 3000 });
      expect(sonnerSpy.toast.info).toHaveBeenCalledWith('ข้อมูลเพิ่มเติม', { duration: 3000 });
      expect(sonnerSpy.toast.error).toHaveBeenCalledWith('ไม่สามารถบันทึกได้', { duration: 5000 });

      render(<Toaster position="top-center" closeButton />);
      const toaster = screen.getByTestId('sonner-toaster');
      expect(toaster.getAttribute('data-rich-colors')).toBe('true');
      expect(toaster.getAttribute('aria-label')).toBe('การแจ้งเตือน');

      const style = (sonnerSpy.capturedToasterProps?.style ?? {}) as Record<string, string>;
      expect(style.fontFamily).toBe('var(--font-body)');
      expect(style['--success-text']).toBe('var(--success)');
      expect(style['--success-bg']).toBe('var(--success-muted)');
      expect(style['--error-text']).toBe('var(--destructive)');
      expect(style['--error-bg']).toBe('var(--destructive-muted)');
      expect(style['--warning-text']).toBe('var(--warning)');
      expect(style['--info-text']).toBe('var(--info)');
      expect(style['--border-radius']).toBe('var(--radius-xl)');

      const loadingSvg = screen.getByTestId('sonner-loading-icon').querySelector('svg');
      expect(loadingSvg?.getAttribute('class')).toContain('motion-reduce:animate-none');
    });
  });

  describe('Footer, StatusSurface, and Next.js 16 app/error.tsx', () => {
    it('gives Footer mobile-friendly link targets, translate="no" on MilerDev, and new-tab cues on external social links', () => {
      const { container } = render(<Footer />);

      const brandSpans = [...container.querySelectorAll('span[translate="no"]')].filter(
        (node) => node.textContent === 'MilerDev',
      );
      expect(brandSpans.length).toBeGreaterThanOrEqual(2);

      for (const social of ['Facebook', 'YouTube', 'Discord']) {
        const link = screen.getByRole('link', { name: `${social} (เปิดในแท็บใหม่)` });
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      }

      const coursesLink = screen.getByRole('link', { name: 'คอร์สทั้งหมด' });
      expect(coursesLink.className).toContain('min-h-10');
      expect(coursesLink.className).toContain('py-1.5');
    });

    it('upgrades app/error.tsx to retry() with SkipToMainContent, standalone min-h-dvh, and text-h1', () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const retry = vi.fn();

      const { container } = render(<AppError error={new Error('db secret')} retry={retry} />);

      const skipLink = screen.getByRole('link', { name: 'ข้ามไปเนื้อหาหลัก' });
      expect(skipLink.getAttribute('href')).toBe('#main-content');

      const main = container.querySelector('main');
      expect(main?.className).toContain('min-h-dvh');

      const heading = screen.getByRole('heading', { level: 1, name: 'เกิดข้อผิดพลาด' });
      expect(heading.className).toContain('text-h1');

      fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่อีกครั้ง' }));
      expect(retry).toHaveBeenCalledTimes(1);
    });

    it('aligns default StatusSurface height to calc(100dvh - 4.5rem) below the h-18 navbar', () => {
      const { container } = render(
        <StatusSurface
          code="404"
          routeLabel="Route / Missing"
          title="ไม่พบหน้านี้"
          description="คำอธิบาย"
          note="หมายเหตุ"
        >
          <Link href="/">กลับหน้าแรก</Link>
        </StatusSurface>,
      );

      expect(container.querySelector('main')?.className).toContain('min-h-[calc(100dvh-4.5rem)]');
    });
  });

  describe('Media, LCP, FAQ mobile chips, LegalDocument, and campaign/info pages', () => {
    it('supports eager LCP loading on CourseCard and enables it for the first row on /courses', () => {
      const decisionFacts = deriveCourseDecisionFacts({
        slug: 'typescript-basics',
        regularPrice: 1290,
        lessonCount: 10,
      }, { now: new Date('2026-09-01T05:00:00.000Z') });

      const { container: eagerContainer } = render(
        <CourseCard
          id="c-1"
          title="TypeScript พื้นฐาน"
          slug="typescript-basics"
          description="เรียน TypeScript"
          thumbnailUrl="https://milerdev.b-cdn.net/courses/ts.png"
          decisionFacts={decisionFacts}
          eager
        />,
      );
      const eagerImg = eagerContainer.querySelector('img');
      expect(eagerImg?.getAttribute('loading')).toBe('eager');
      expect(eagerImg?.getAttribute('fetchpriority')).toBe('high');

      const { container: lazyContainer } = render(
        <CourseCard
          id="c-2"
          title="TypeScript ขั้นสูง"
          slug="typescript-advanced"
          description="เรียน TypeScript ขั้นสูง"
          thumbnailUrl="https://milerdev.b-cdn.net/courses/ts-adv.png"
          decisionFacts={decisionFacts}
        />,
      );
      const lazyImg = lazyContainer.querySelector('img');
      expect(lazyImg?.getAttribute('loading')).toBe('lazy');
      expect(lazyImg?.getAttribute('fetchpriority')).toBeNull();

      const catalogSource = readSource('src/app/courses/page.tsx');
      expect(catalogSource).toContain('eager={index === 0}');
    });

    it('uses host-aware image optimization on CourseInstructorCard and explicit dimensions + lazy/async on AdminCoursesTable', () => {
      const { container: optimizedContainer } = render(
        <CourseInstructorCard
          instructor={{
            name: 'ผู้สอนทดสอบ',
            avatarUrl: 'https://milerdev.b-cdn.net/avatars/teacher.jpg',
            headline: 'วิศวกรซอฟต์แวร์',
            bio: null,
            profileLinks: null,
          }}
        />,
      );
      expect(optimizedContainer.querySelector('img')?.getAttribute('src')).toContain('/_next/image');

      const { container: externalContainer } = render(
        <CourseInstructorCard
          instructor={{
            name: 'ผู้สอนภายนอก',
            avatarUrl: 'https://cdn.example.com/avatar.jpg',
            headline: null,
            bio: null,
            profileLinks: null,
          }}
        />,
      );
      expect(externalContainer.querySelector('img')?.getAttribute('src')).toBe('https://cdn.example.com/avatar.jpg');

      const adminCourse: AdminCourse = {
        id: 'course-1',
        title: 'Next.js จริงจัง',
        slug: 'nextjs-real',
        description: null,
        price: '1990',
        promoPrice: null,
        promoStartsAt: null,
        promoEndsAt: null,
        status: 'published',
        thumbnailUrl: 'https://cdn.example.com/cover.jpg',
        createdAt: '2026-09-01T00:00:00.000Z',
        lessonCount: 10,
        enrollmentCount: 5,
      };
      const { container: tableContainer } = render(<AdminCoursesTable courses={[adminCourse]} />);
      const thumb = tableContainer.querySelector('img');
      expect(thumb?.getAttribute('width')).toBe('96');
      expect(thumb?.getAttribute('height')).toBe('56');
      expect(thumb?.getAttribute('loading')).toBe('lazy');
      expect(thumb?.getAttribute('decoding')).toBe('async');

      // Small brand logos do not carry deprecated Next.js 16 `priority`.
      expect(readSource('src/components/layout/PublicNavigationBar.tsx')).not.toMatch(/\bpriority\b/);
      expect(readSource('src/components/auth/AuthShell.tsx')).not.toMatch(/\bpriority\b/);
    });

    it('renders mobile horizontal FAQ category jump chips below lg: and hides them while searching', () => {
      render(
        <FAQSearch categories={FAQ_CATEGORIES} nav={<nav aria-label="หมวดคำถาม" />} footer={<p>ติดต่อเรา</p>}>
          <p>รายการคำถามทั้งหมด</p>
        </FAQSearch>,
      );

      const mobileNav = screen.getByRole('navigation', { name: 'ข้ามไปยังหมวดคำถาม' });
      expect(mobileNav.className).toContain('overflow-x-auto');
      expect(mobileNav.className).toContain('lg:hidden');

      const chips = within(mobileNav).getAllByRole('link');
      expect(chips).toHaveLength(FAQ_CATEGORIES.length);
      expect(chips[0].getAttribute('href')).toBe('#faq-category-1');
      expect(chips[0].textContent).toBe(FAQ_CATEGORIES[0].title);

      fireEvent.change(screen.getByLabelText('ค้นหาคำถาม'), { target: { value: 'คืนเงิน' } });
      expect(screen.queryByRole('navigation', { name: 'ข้ามไปยังหมวดคำถาม' })).toBeNull();

      fireEvent.change(screen.getByLabelText('ค้นหาคำถาม'), { target: { value: '' } });
      expect(screen.getByRole('navigation', { name: 'ข้ามไปยังหมวดคำถาม' })).toBeTruthy();
    });

    it('upgrades LegalDocument prose to text-base leading-8 max-w-3xl and removes redundant อัปเดต label', () => {
      const { container } = render(
        <LegalDocument
          title="เงื่อนไขการใช้งาน"
          lede="รายละเอียดข้อตกลง"
          updatedLabel="อัปเดตล่าสุด: 1 มกราคม 2568"
          sections={[{ id: 'sec-1', title: 'หัวข้อแรก' }]}
        >
          <LegalSection id="sec-1" number="01" title="หัวข้อแรก">
            <p>เนื้อหาเงื่อนไขภาษาไทย</p>
          </LegalSection>
        </LegalDocument>,
      );

      const proseWrapper = screen.getByText('เนื้อหาเงื่อนไขภาษาไทย').parentElement;
      expect(proseWrapper?.className).toContain('text-base');
      expect(proseWrapper?.className).toContain('leading-8');
      expect(proseWrapper?.className).toContain('max-w-3xl');

      const dts = [...container.querySelectorAll('dt')].map((node) => node.textContent);
      expect(dts).not.toContain('อัปเดต');
      expect(dts).toContain('ฉบับเอกสาร');

      // Mobile TOC keeps aria-label on its <aside> landmark so AccordionTrigger matches visible text (WCAG 2.5.3).
      const mobileAside = screen.getByRole('complementary', { name: 'สารบัญบนมือถือ' });
      const trigger = within(mobileAside).getByRole('button');
      expect(trigger.getAttribute('aria-label')).toBeNull();
      expect(trigger.textContent).toContain('สารบัญ');
    });

    it('migrates FAQ/Contact/Hostinger navy surfaces to semantic tokens and passes promotion to Navbar on /hostinger', async () => {
      for (const path of ['src/app/faq/page.tsx', 'src/app/contact/page.tsx', 'src/app/hostinger/page.tsx']) {
        const source = readSource(path);
        expect(source, path).not.toContain('text-white');
        expect(source, path).not.toContain('bg-white/5');
      }

      const element = await HostingerPage();
      render(element);
      expect(hostingerDeps.navbarProps?.promotion).toEqual(hostingerDeps.promotion);
    });
  });
});
