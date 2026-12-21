// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireMember: vi.fn(async () => ({
    id: 'user-1',
    name: 'สมชาย เรียนดี',
    email: 'somchai@example.test',
    role: 'student',
  })),
  readNavbarSession: vi.fn(async () => null),
  getSitePromotion: vi.fn(async () => null),
  getPublicTurnstileSiteKey: vi.fn(() => ''),
  checkRateLimit: vi.fn(() => ({ success: false, remaining: 0, resetAt: Date.now() + 60_000 })),
  getPublicCertificateVerification: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  dbSelectResults: [] as unknown[][],
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/profile',
  notFound: mocks.notFound,
}));
vi.mock('next/image', () => ({
  default: ({ src, alt, ...rest }: { src: string; alt: string; [key: string]: unknown }) => (
    <img src={src} alt={alt} {...rest} />
  ),
}));
vi.mock('@/lib/auth/member-access', () => ({ requireMember: mocks.requireMember }));
vi.mock('@/lib/navbar-session', () => ({ readNavbarSession: mocks.readNavbarSession }));
vi.mock('@/lib/courses/site-promotion', () => ({ getSitePromotion: mocks.getSitePromotion }));
vi.mock('@/lib/security/turnstile', () => ({ getPublicTurnstileSiteKey: mocks.getPublicTurnstileSiteKey }));
vi.mock('@/lib/security/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/security/rate-limit')>();
  return { ...actual, checkRateLimit: mocks.checkRateLimit };
});
vi.mock('@/lib/certificates/credentials', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/certificates/credentials')>();
  return { ...actual, getPublicCertificateVerification: mocks.getPublicCertificateVerification };
});
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => {
          const result = mocks.dbSelectResults.shift() ?? [];
          const promise = Promise.resolve(result);
          return Object.assign(promise, {
            limit: () => Promise.resolve(result),
          });
        },
      }),
    }),
  },
}));
vi.mock('@/components/layout/Navbar', () => ({ default: () => <nav aria-label="mock-navbar" /> }));
vi.mock('@/components/layout/Footer', () => ({ default: () => <footer /> }));
vi.mock('@/components/video/BunnyPlayer', () => ({ default: () => <div data-testid="player" /> }));
vi.mock('@/components/ui/Toast', () => ({ showToast: vi.fn() }));
vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: null }),
  signOut: vi.fn(async () => undefined),
}));

import CertificatePage from '@/app/certificate/[code]/page';
import ContactPage from '@/app/contact/page';
import FAQPage from '@/app/faq/page';
import ProfilePage from '@/app/profile/page';
import AuthShell from '@/components/auth/AuthShell';
import LegalDocument, { LegalSection } from '@/components/content/LegalDocument';
import LearnPageClient from '@/components/course/LearnPageClient';

function expectNoProhibitedCardAria(container: HTMLElement) {
  const genericSlots = container.querySelectorAll('[data-slot="card"], [data-slot="empty"]');
  expect(genericSlots.length).toBeGreaterThan(0);
  for (const el of genericSlots) {
    if (el.getAttribute('role')) continue;
    expect(el.getAttribute('aria-label')).toBeNull();
    expect(el.getAttribute('aria-labelledby')).toBeNull();
  }
}

function getHeadingLevels(container: HTMLElement): number[] {
  return [...container.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((el) => Number(el.tagName.slice(1)));
}

function expectNoHeadingSkip(levels: number[]) {
  expect(levels.length).toBeGreaterThan(0);
  expect(levels[0]).toBe(1);
  for (let i = 1; i < levels.length; i++) {
    expect(levels[i] - levels[i - 1], `Heading jump from h${levels[i - 1]} to h${levels[i]}`).toBeLessThanOrEqual(1);
  }
}

describe('Heading hierarchy and semantic landmark containers (FE-016)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.dbSelectResults = [];
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  it('uses h2 on LegalDocument mobile TOC accordion so headings do not jump from h1 to h3', () => {
    const { container } = render(
      <LegalDocument
        title="นโยบายความเป็นส่วนตัว"
        lede="รายละเอียดการจัดเก็บข้อมูล"
        updatedLabel="อัปเดตล่าสุด: 1 มกราคม 2569"
        sections={[{ id: 'intro', title: 'ขอบเขต' }]}
      >
        <LegalSection id="intro" number="01" title="ขอบเขต">
          <p>ข้อความทดสอบ</p>
        </LegalSection>
      </LegalDocument>,
    );

    const mobileAside = screen.getByRole('complementary', { name: 'สารบัญบนมือถือ' });
    expect(mobileAside.querySelector('h2')).not.toBeNull();
    expect(mobileAside.querySelector('h3')).toBeNull();
    expectNoHeadingSkip(getHeadingLevels(container));
  });

  it('gives ProfilePage h1 -> h2 -> h3 heading order and wraps Cards in named <section> landmarks', async () => {
    mocks.dbSelectResults = [
      [
        {
          id: 'user-1',
          name: 'สมชาย เรียนดี',
          email: 'somchai@example.test',
          avatarUrl: null,
          role: 'student',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          hasPassword: 1,
        },
      ],
      [{ count: 2 }],
      [{ count: 0 }],
    ];

    const element = await ProfilePage();
    const { container } = render(element);

    expectNoHeadingSkip(getHeadingLevels(container));
    expect(screen.getByRole('heading', { level: 1, name: 'บัญชีของฉัน' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'สมชาย เรียนดี' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'ชื่อในบัญชี' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'การเข้าสู่ระบบ' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: /เปลี่ยนรหัสผ่าน/ })).toBeTruthy();
    expectNoProhibitedCardAria(container);
  });

  it('uses h2 headings and <aside> landmark on ContactPage without ARIA naming on Card divs', async () => {
    const element = await ContactPage();
    const { container } = render(element);

    expectNoHeadingSkip(getHeadingLevels(container));
    expect(screen.getByRole('heading', { level: 2, name: 'ส่งข้อความถึงทีม' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'ช่องทางอื่น' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'ช่องทางอื่น' })).toBeTruthy();
    expectNoProhibitedCardAria(container);
  });

  it('wraps FAQPage contact footer Card in a <section> landmark', async () => {
    const element = await FAQPage();
    const { container } = render(element);

    expect(screen.getByRole('region', { name: 'ยังไม่เจอคำตอบที่ตรงกับเรื่องของคุณ' })).toBeTruthy();
    expectNoProhibitedCardAria(container);
  });

  it('wraps AuthShell cards in <section> and <aside> landmarks without ARIA naming on Card divs', () => {
    const { container } = render(
      <AuthShell
        pageId="forgot-password"
        variant="recovery"
        panelTitle="ลืมรหัสผ่าน"
        panelDescription="กรอกอีเมลเพื่อรับลิงก์ตั้งรหัสผ่านใหม่"
        contextTitle="กู้คืนบัญชีอย่างปลอดภัย"
        contextDescription="ตรวจสอบอีเมลที่ใช้สมัคร"
        evidence={[{ label: 'ขั้นตอนที่ 1', text: 'รับลิงก์ทางอีเมล' }]}
      >
        <p>ฟอร์มกู้คืน</p>
      </AuthShell>,
    );

    expect(screen.getByRole('complementary', { name: 'กู้คืนบัญชีอย่างปลอดภัย' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'ลืมรหัสผ่าน' })).toBeTruthy();
    expectNoProhibitedCardAria(container);
  });

  it('wraps LearnPageClient lesson content Card and Empty state in named <section> landmarks with h2 heading', () => {
    const baseCourse = {
      id: 'c1',
      title: 'Next.js Fundamentals',
      slug: 'nextjs-fundamentals',
    };
    const curriculumLessons = [
      {
        id: 'l1',
        title: 'บทนำ',
        videoDuration: 0,
        isFreePreview: true,
        sectionId: null,
        sectionTitle: null,
      },
      {
        id: 'l2',
        title: 'บทว่าง',
        videoDuration: 0,
        isFreePreview: true,
        sectionId: null,
        sectionTitle: null,
      },
    ];
    const { container, rerender } = render(
      <LearnPageClient
        course={baseCourse}
        currentLesson={{
          id: 'l1',
          title: 'บทนำ',
          content: '<p>เนื้อหาทดสอบ</p>',
          videoUrl: null,
          videoDuration: 0,
          isFreePreview: true,
        }}
        allLessons={curriculumLessons}
        prevLesson={null}
        nextLesson={curriculumLessons[1]}
        currentIndex={0}
        isEnrolled={true}
        canTrackProgress={false}
        completedLessonIds={[]}
        currentProgress={{ completed: false, watchTimeSeconds: 0 }}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'เนื้อหาบทเรียน' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'เนื้อหาบทเรียน' })).toBeTruthy();
    expectNoProhibitedCardAria(container);

    rerender(
      <LearnPageClient
        course={baseCourse}
        currentLesson={{
          id: 'l2',
          title: 'บทว่าง',
          content: null,
          videoUrl: null,
          videoDuration: 0,
          isFreePreview: true,
        }}
        allLessons={curriculumLessons}
        prevLesson={curriculumLessons[0]}
        nextLesson={null}
        currentIndex={1}
        isEnrolled={true}
        canTrackProgress={false}
        completedLessonIds={[]}
        currentProgress={{ completed: false, watchTimeSeconds: 0 }}
      />,
    );

    expect(screen.getByRole('region', { name: 'ไม่มีเนื้อหาบทเรียน' })).toBeTruthy();
    expectNoProhibitedCardAria(container);
  });

  it('renders an h1 heading on the rate-limited /certificate/[code] state', async () => {
    mocks.checkRateLimit.mockReturnValue({ success: false, remaining: 0, resetAt: Date.now() + 60_000 });
    const element = await CertificatePage({ params: Promise.resolve({ code: 'MD-TEST-123' }) });
    render(element);

    expect(screen.getByRole('heading', { level: 1, name: 'ตรวจสอบใบรับรอง' })).toBeTruthy();
    expect(screen.getByText('ตรวจสอบใบรับรองถี่เกินไป')).toBeTruthy();
  });
});
