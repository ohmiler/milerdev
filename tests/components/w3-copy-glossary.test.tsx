// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: '/admin/bundles',
  session: { data: null as { user: { id: string } } | null, status: 'unauthenticated' as 'authenticated' | 'unauthenticated' | 'loading' },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  usePathname: () => mocks.pathname,
}));

vi.mock('@/lib/auth-client', () => ({
  useSession: () => mocks.session,
}));

vi.mock('@/components/admin/ImageUpload', () => ({
  default: () => <div data-testid="image-upload" />,
}));

vi.mock('@/components/ui/Toast', () => ({
  showToast: vi.fn(),
}));

import { COURSE_FAQ_ITEMS, FAQ_CATEGORIES, HOME_FAQ_ITEMS, SALE_FAQ_ITEMS } from '@/app/faq/faq-data';
import AdminAuditLogsPage from '@/app/admin/audit-logs/page';
import AdminBundlesPage from '@/app/admin/bundles/page';
import AdminHeader from '@/components/admin/AdminHeader';
import ReconciliationCaseDetails from '@/components/admin/ReconciliationCaseDetails';
import BundleEnrollButton from '@/components/bundle/BundleEnrollButton';
import CourseDetailClient, { CourseDetailProvider } from '@/components/course/CourseDetailClient';
import CourseLessonList from '@/components/course/CourseLessonList';
import EnrollButton from '@/components/course/EnrollButton';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';

const readSource = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

const jsonResponse = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname = '/admin/bundles';
  mocks.session = { data: null, status: 'unauthenticated' };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('W3.2b CONTEXT.md Thai glossary copy alignment', () => {
  it('uses ชุดคอร์ส instead of English Bundle across all visitor-facing FAQ items', () => {
    const allItems = [
      ...FAQ_CATEGORIES.flatMap((category) => category.items),
      ...HOME_FAQ_ITEMS,
      ...COURSE_FAQ_ITEMS,
      ...SALE_FAQ_ITEMS,
    ];

    for (const item of allItems) {
      expect(item.q).not.toMatch(/\bbundle\b/i);
      expect(item.a).not.toMatch(/\bbundle\b/i);
    }

    const bundleFaq = SALE_FAQ_ITEMS.find((item) => item.q === 'ชุดคอร์สคืออะไร?');
    expect(bundleFaq).toBeDefined();
    expect(bundleFaq?.a).toContain('ชุดคอร์ส');
  });

  it('formats paid course prices with canonical th-TH THB currency, tabular-nums, and Unicode ellipsis while checking', () => {
    const { rerender } = render(
      <EnrollButton courseId="c-1" courseSlug="next-course" price={2490} />,
    );

    const buyButton = screen.getByRole('button', { name: 'ซื้อคอร์สนี้ ฿2,490' });
    expect(buyButton.className).toContain('tabular-nums');

    rerender(<EnrollButton courseId="c-1" courseSlug="next-course" price={990.25} />);
    expect(screen.getByRole('button', { name: 'ซื้อคอร์สนี้ ฿990.25' })).toBeTruthy();

    mocks.session = { data: { user: { id: 'member-1' } }, status: 'loading' };
    rerender(<EnrollButton courseId="c-1" courseSlug="next-course" price={2490} />);
    expect(screen.getByRole('button', { name: 'กำลังตรวจสอบ…' })).toBeTruthy();
  });

  it('uses ลงทะเบียนเรียน and ราคาคอร์ส consistently across course and bundle purchase components', () => {
    const readyFacts = deriveCourseDecisionFacts(
      { slug: 'ts', regularPrice: 1500, lessonCount: 10 },
      { now: new Date('2026-12-01T00:00:00Z') },
    );
    const unreadyFacts = deriveCourseDecisionFacts(
      { slug: 'ts-soon', regularPrice: 1500, lessonCount: 0 },
      { now: new Date('2026-12-01T00:00:00Z') },
    );

    const { rerender } = render(
      <CourseDetailProvider initialStatus="not-enrolled">
        <CourseDetailClient courseId="c-1" courseSlug="ts" decisionFacts={readyFacts} renderMode="button" />
      </CourseDetailProvider>,
    );
    expect(screen.getByText('ราคาคอร์ส')).toBeTruthy();
    expect(screen.queryByText('ค่าสมัครคอร์ส')).toBeNull();

    rerender(
      <CourseDetailProvider initialStatus="not-enrolled">
        <CourseDetailClient courseId="c-2" courseSlug="ts-soon" decisionFacts={unreadyFacts} renderMode="button" />
      </CourseDetailProvider>,
    );
    expect(screen.getByRole('button', { name: 'ยังไม่เปิดให้ลงทะเบียนเรียน' })).toBeTruthy();
    expect(screen.queryByText(/รับสมัคร/)).toBeNull();

    cleanup();
    render(
      <CourseLessonList
        lessons={[{ id: 'l-1', title: 'บทเรียนที่ล็อก', videoDuration: 120, isFreePreview: false }]}
        courseSlug="ts"
        courseId="c-1"
      />,
    );
    expect(screen.getByRole('button', { name: /บทเรียนที่ล็อก .*ต้องลงทะเบียนเรียนก่อน$/ })).toBeTruthy();

    cleanup();
    const unreadyBundle = deriveBundleDecisionFacts(
      {
        slug: 'pack',
        price: 1990,
        courses: [{ id: 'c-1', title: 'TS', slug: 'ts', orderIndex: 0, regularPrice: 2500, lessonCount: 0 }],
      },
      { now: new Date('2026-12-01T00:00:00Z') },
    );
    render(<BundleEnrollButton bundleId="b-1" bundleSlug="pack" decisionFacts={unreadyBundle} />);
    expect(screen.getByText('จะเปิดให้ลงทะเบียนเรียนเมื่อทุกคอร์สในชุดมีบทเรียนพร้อมแล้ว')).toBeTruthy();
    expect(screen.queryByText(/รับสมัคร/)).toBeNull();
  });

  it('uses ชุดคอร์สนี้ and บัญชีสมาชิก/สมาชิก on auth, profile, and payments pages', () => {
    const login = readSource('src/app/login/page.tsx');
    const register = readSource('src/app/register/page.tsx');
    const forgot = readSource('src/app/forgot-password/page.tsx');
    const profile = readSource('src/app/profile/page.tsx');
    const payments = readSource('src/app/dashboard/payments/page.tsx');

    expect(login).toContain('ชุดคอร์สนี้');
    expect(login).not.toContain('แพ็กนี้');
    expect(register).toContain('ชุดคอร์สนี้');
    expect(register).not.toContain('แพ็กนี้');
    expect(forgot).toContain('บัญชีสมาชิก');
    expect(forgot).not.toContain('บัญชีของผู้เรียน');
    expect(profile).toContain("return 'สมาชิก';");
    expect(profile).toContain('บัญชีสมาชิก');
    expect(profile).not.toContain('บัญชีผู้เรียน');
    expect(payments).toContain('บัญชีสมาชิก');
    expect(payments).not.toContain('บัญชีผู้เรียน');
  });

  it('aligns admin header, reconciliation details, bundles, and audit logs to Thai glossary terms', async () => {
    const user = userEvent.setup();

    render(<AdminHeader userName="Miler Admin" />);
    await user.click(screen.getByRole('button', { name: 'เปิดเมนูผู้ดูแลระบบ' }));
    const mobileSheet = await screen.findByRole('dialog');
    expect(within(mobileSheet).getByText('ศูนย์จัดการ MilerDev')).toBeTruthy();
    expect(within(mobileSheet).queryByText('MilerDev Admin')).toBeNull();

    cleanup();
    render(
      <ReconciliationCaseDetails
        rowStatus="verifying"
        onRetry={vi.fn()}
        state={{
          status: 'ready',
          data: {
            payment: {
              id: 'pay-1',
              status: 'verifying',
              method: 'promptpay',
              amount: '2490.00',
              currency: 'THB',
              itemTitle: 'ชุดคอร์ส Full-Stack',
              itemType: 'bundle',
              createdAt: '2026-12-01T10:00:00.000Z',
              retryCount: 0,
              lastRetryAt: null,
              transactionReference: null,
            },
            payer: { name: 'สมชาย', email: 'somchai@example.test' },
            entitlement: { kind: 'bundle', total: 3, enrolled: 1 },
            history: [],
            decision: { canDecide: true, maxRetries: 3 },
          },
        }}
      />,
    );
    expect(screen.getByText('ชุดคอร์ส')).toBeTruthy();
    expect(screen.getByText('ลงทะเบียนเรียนแล้ว 1 จาก 3 คอร์สในชุดคอร์ส')).toBeTruthy();
    expect(screen.queryByText(/\bBundle\b/)).toBeNull();
    expect(screen.queryByText(/\bCourse\b/)).toBeNull();

    cleanup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/admin/courses') return jsonResponse({ courses: [] });
        if (url === '/api/admin/bundles') {
          return jsonResponse({
            bundles: [
              {
                id: 'b-1',
                title: 'ชุดเริ่มต้น',
                slug: 'starter',
                description: null,
                thumbnailUrl: null,
                price: '1990',
                status: 'archived',
                courses: [],
                courseCount: 2,
                totalOriginalPrice: 2990,
                discount: 33,
                createdAt: '2026-12-01T00:00:00.000Z',
              },
            ],
          });
        }
        return jsonResponse({ logs: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 }, filters: { entityTypes: [], actions: [] } });
      }),
    );

    render(<AdminBundlesPage />);
    expect(await screen.findByText('เก็บเข้าคลัง')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'สร้างชุดคอร์ส' })).toBeTruthy();
    expect(screen.queryByText('เก็บถาวร')).toBeNull();
    expect(screen.queryByText(/\bBundle\b/)).toBeNull();

    cleanup();
    render(<AdminAuditLogsPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'บันทึกกิจกรรมระบบ' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'ค้นหาบันทึกกิจกรรมระบบ' })).toBeTruthy();
    expect(screen.queryByLabelText(/audit log/i)).toBeNull();
  });

  it('keeps design system and visual specimen docs synced with current production truth', () => {
    const systemDoc = readSource('docs/design/system.md');
    const specimenDoc = readSource('docs/wayfinder/visual-consistency-specimen.md');

    for (const expected of [
      'Anuphan',
      'IBM Plex Sans Thai',
      'JetBrains Mono',
      '--text-body',
      '--navy-foreground',
      'admin-theme.css',
      'h-11 rounded-xl',
      'h-9 rounded-lg',
      'z-30',
      'z-40',
      'z-50',
      'z-[60]',
    ]) {
      expect(systemDoc).toContain(expected);
    }
    expect(systemDoc).not.toMatch(/\bInter\b/);

    expect(specimenDoc).toContain('Anuphan');
    expect(specimenDoc).toContain('IBM Plex Sans Thai');
    expect(specimenDoc).not.toMatch(/\bPrompt\b/);
    expect(specimenDoc).not.toMatch(/\bInter\b/);
    expect(specimenDoc).not.toContain('/blog');
    expect(specimenDoc).not.toContain('transition-all');
  });
});
