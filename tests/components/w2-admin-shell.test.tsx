// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navMock = vi.hoisted(() => ({
  pathname: '/admin',
  searchParams: new URLSearchParams(),
  params: { id: 'learner-1' },
  push: vi.fn(),
  refresh: vi.fn(),
}));
const authMock = vi.hoisted(() => ({
  requireAdminPage: vi.fn(async () => ({
    id: 'admin-1',
    name: 'Miler Admin',
    email: 'admin@milerdev.test',
    role: 'admin',
  })),
}));
const toastMock = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => navMock.pathname,
  useSearchParams: () => navMock.searchParams,
  useParams: () => navMock.params,
  useRouter: () => ({ push: navMock.push, refresh: navMock.refresh }),
}));
vi.mock('@/lib/auth/admin-page', () => ({ requireAdminPage: authMock.requireAdminPage }));
vi.mock('@/lib/courses/admin-lifecycle-client', () => ({ transitionAdminCourse: vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ showToast: toastMock.showToast }));

import AdminDashboardView, { type AdminDashboardData } from '@/app/admin/AdminDashboardView';
import AdminBundlesPage from '@/app/admin/bundles/page';
import AdminLayout from '@/app/admin/layout';
import AdminLoading from '@/app/admin/loading';
import AdminReviewsPage from '@/app/admin/reviews/page';
import AdminUserDetailPage from '@/app/admin/users/[id]/page';
import AdminCoursesTable, { type Course } from '@/components/admin/AdminCoursesTable';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminReconciliationPanel from '@/components/admin/AdminReconciliationPanel';
import AdminSidebar from '@/components/admin/AdminSidebar';
import { CourseEnrollmentsView, type CourseEnrollmentsData } from '@/components/admin/CourseEnrollmentsView';
import {
  adminAllLinks,
  getAdminBreadcrumbs,
  getAdminNavTitle,
  isAdminNavActive,
} from '@/components/admin/adminNav';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const makeCourse = (overrides: Partial<Course> = {}): Course => ({
  id: 'course-1',
  title: 'Next.js Production',
  slug: 'nextjs-production',
  description: null,
  price: '1990',
  promoPrice: null,
  promoStartsAt: null,
  promoEndsAt: null,
  status: 'published',
  thumbnailUrl: 'https://cdn.example.test/next.jpg',
  createdAt: '2026-09-01T00:00:00.000Z',
  lessonCount: 10,
  enrollmentCount: 25,
  ...overrides,
});

describe('W2.4a Admin Shell, Navigation, Breadcrumbs & Operational Workflows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navMock.pathname = '/admin';
    navMock.searchParams = new URLSearchParams();
    navMock.params = { id: 'learner-1' };
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  describe('AdminLayout, AdminSidebar, AdminHeader, adminNav & AdminLoading', () => {
    it('renders SkipToMainContent, focusable #main-content, and muted canvas hierarchy in AdminLayout', async () => {
      navMock.pathname = '/admin/courses';
      const element = await AdminLayout({ children: <h1>จัดการคอร์ส</h1> });
      const { container } = render(element);

      const skipLink = screen.getByRole('link', { name: 'ข้ามไปเนื้อหาหลัก' });
      expect(skipLink.getAttribute('href')).toBe('#main-content');

      const main = screen.getByRole('main');
      expect(main.id).toBe('main-content');
      expect(main.getAttribute('tabindex')).toBe('-1');
      expect(container.querySelector('.admin-theme')?.className).toContain('bg-muted');
    });

    it('gives AdminSidebar an aria-label and uses <p> (no headings) before <main> h1', () => {
      navMock.pathname = '/admin/lessons/lesson-42/edit';
      const { container } = render(<AdminSidebar userName="Miler Admin" />);

      const aside = screen.getByRole('complementary', { name: 'แถบนำทางผู้ดูแลระบบ' });
      expect(aside).toBeTruthy();
      expect(container.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(0);
      expect(within(aside).getByText('คุณภาพและยอดขาย').tagName).toBe('P');
      expect(within(aside).getByRole('link', { name: 'คอร์ส' }).getAttribute('aria-current')).toBe('page');
    });

    it('maps /admin/lessons/* under คอร์ส and /admin/audit-logs under รายงาน with unified audit log title', () => {
      const coursesLink = adminAllLinks.find((link) => link.href === '/admin/courses')!;
      const reportsLink = adminAllLinks.find((link) => link.href === '/admin/reports')!;

      expect(isAdminNavActive('/admin/lessons/lesson-1/edit', coursesLink)).toBe(true);
      expect(isAdminNavActive('/admin/audit-logs', reportsLink)).toBe(true);
      expect(getAdminNavTitle('/admin/lessons/lesson-1/edit')).toBe('คอร์ส');
      expect(getAdminNavTitle('/admin/audit-logs')).toBe('บันทึกกิจกรรมระบบ');
      expect(getAdminBreadcrumbs('/admin/lessons/lesson-1/edit')).toEqual([
        { label: 'คอร์ส', href: '/admin/courses' },
        { label: 'แก้ไขบทเรียน' },
      ]);
      expect(getAdminBreadcrumbs('/admin/users/user-99')).toEqual([
        { label: 'ผู้เรียน', href: '/admin/users' },
        { label: 'รายละเอียด' },
      ]);
      expect(getAdminBreadcrumbs('/admin/audit-logs')).toEqual([
        { label: 'รายงาน', href: '/admin/reports' },
        { label: 'บันทึกกิจกรรมระบบ' },
      ]);
    });

    it('renders contextual breadcrumbs, 44px mobile buttons, focus rings, and avoids desktop profile duplication in AdminHeader', () => {
      navMock.pathname = '/admin/lessons/lesson-9/edit';
      render(<AdminHeader userName="Miler Admin" />);

      const breadcrumbNav = screen.getByRole('navigation', { name: 'ตำแหน่งหน้าปัจจุบัน' });
      expect(within(breadcrumbNav).getByRole('link', { name: 'คอร์ส' }).getAttribute('href')).toBe('/admin/courses');
      expect(within(breadcrumbNav).getByText('แก้ไขบทเรียน').getAttribute('aria-current')).toBe('page');

      // Desktop top bar should not duplicate static sidebar profile chrome.
      expect(screen.queryByText('เปิดบัญชีของฉัน')).toBeNull();

      // Mobile header buttons use size="icon" (44px) and logo link has visible focus ring.
      const siteLink = screen.getByRole('link', { name: 'ไปหน้าเว็บไซต์' });
      expect(siteLink.getAttribute('data-size')).toBe('icon');
      const menuButton = screen.getByRole('button', { name: 'เปิดเมนูผู้ดูแลระบบ' });
      expect(menuButton.getAttribute('data-size')).toBe('icon');
      const mobileLogo = screen.getByRole('link', { name: /MilerDev/ });
      expect(mobileLogo.className).toContain('focus-visible:ring-2');
    });

    it('renders AdminLoading skeleton with status semantics', () => {
      render(<AdminLoading />);

      const status = screen.getByRole('status', { name: 'กำลังโหลดหน้าผู้ดูแลระบบ' });
      expect(status.getAttribute('aria-busy')).toBe('true');
    });
  });

  describe('AdminCoursesTable & AdminDashboardView', () => {
    it('syncs rows when courses prop changes on router.refresh() and avoids duplicate mobile health badges', () => {
      const initial = [makeCourse({ id: 'c1', title: 'React 18', status: 'draft', lessonCount: 0 })];
      const updated = [makeCourse({ id: 'c1', title: 'React 19', status: 'published', lessonCount: 12 })];

      const { rerender, container } = render(<AdminCoursesTable courses={initial} />);
      expect(screen.getAllByText('React 18').length).toBeGreaterThan(0);

      // Mobile card renders health badge once (inside CourseIdentity), not twice.
      const mobileCard = container.querySelector('.md\\:hidden [data-slot="card"]') as HTMLElement;
      expect(within(mobileCard).getAllByText('เติมบทเรียน')).toHaveLength(1);

      rerender(<AdminCoursesTable courses={updated} />);
      expect(screen.getAllByText('React 19').length).toBeGreaterThan(0);
      expect(screen.queryByText('React 18')).toBeNull();
    });

    it('applies ?status= and ?health= URL params as initial course filters and clears them cleanly', () => {
      const courses = [
        makeCourse({ id: 'c1', title: 'คอร์สพร้อมขาย', status: 'published', lessonCount: 8, thumbnailUrl: 'https://cdn.example.test/1.jpg' }),
        makeCourse({ id: 'c2', title: 'คอร์สไร้บทเรียน', status: 'draft', lessonCount: 0, thumbnailUrl: null }),
        makeCourse({ id: 'c3', title: 'คอร์สไร้ปก', status: 'published', lessonCount: 5, thumbnailUrl: null }),
      ];

      navMock.searchParams = new URLSearchParams('health=no-lessons');
      const { rerender } = render(<AdminCoursesTable courses={courses} />);
      expect(screen.getAllByText('คอร์สไร้บทเรียน').length).toBeGreaterThan(0);
      expect(screen.queryByText('คอร์สพร้อมขาย')).toBeNull();
      expect(screen.queryByText('คอร์สไร้ปก')).toBeNull();

      navMock.searchParams = new URLSearchParams('health=no-thumbnail&status=published');
      rerender(<AdminCoursesTable courses={courses} />);
      expect(screen.getAllByText('คอร์สไร้ปก').length).toBeGreaterThan(0);
      expect(screen.queryByText('คอร์สไร้บทเรียน')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }));
      expect(screen.getAllByText('คอร์สพร้อมขาย').length).toBeGreaterThan(0);
      expect(screen.getAllByText('คอร์สไร้บทเรียน').length).toBeGreaterThan(0);
    });

    it('deep-links Dashboard attention cards to filtered courses and makes recent activity rows clickable', () => {
      const data: AdminDashboardData = {
        generatedAt: new Date('2026-09-01T08:00:00.000Z'),
        stats: { courses: 5, publishedCourses: 3, users: 50, enrollments: 20, lessons: 30 },
        sevenDay: { revenue: 4990, enrollments: 4 },
        paymentHealth: { completed: 10, pending: 0, verifying: 1, failed: 0, refunded: 0, slipsToReview: 1, slipsFailed: 0 },
        courseAttention: { draft: 2, withoutLessons: 1, withoutThumbnail: 1 },
        recentEnrollments: [
          {
            id: 'enr-1',
            enrolledAt: new Date('2026-09-01T07:00:00.000Z'),
            userId: 'user-7',
            userName: 'สมชาย เรียนดี',
            userEmail: 'somchai@example.test',
            courseTitle: 'Next.js Production',
          },
        ],
        recentPayments: [
          {
            id: 'pay-99',
            amount: '1990',
            status: 'verifying',
            method: 'promptpay',
            createdAt: new Date('2026-09-01T07:30:00.000Z'),
            userName: 'นภา ชำระเงิน',
            userEmail: 'napa@example.test',
          },
        ],
      };

      render(<AdminDashboardView data={data} />);

      const allHrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
      expect(allHrefs).toContain('/admin/courses?health=no-lessons');
      expect(allHrefs).toContain('/admin/courses?health=no-thumbnail');
      expect(allHrefs).toContain('/admin/courses?status=draft');

      const enrollmentLink = screen.getByRole('link', { name: /สมชาย เรียนดี/ });
      expect(enrollmentLink.getAttribute('href')).toBe('/admin/users/user-7');

      const paymentLink = screen.getByRole('link', { name: /นภา ชำระเงิน/ });
      expect(paymentLink.getAttribute('href')).toBe('/admin/payments?tab=reconciliation&status=verifying&q=pay-99');
    });
  });

  describe('AdminReconciliationPanel & CourseEnrollmentsView', () => {
    it('links payer names to /admin/users/[id] and shows count + total THB in bulk mark_failed modal', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          jsonResponse({
            payments: [
              {
                id: 'pay-1',
                userId: 'user-101',
                courseId: 'course-1',
                bundleId: null,
                amount: '990.00',
                currency: 'THB',
                method: 'promptpay',
                status: 'verifying',
                itemTitle: 'React 101',
                slipUrl: null,
                retryCount: 0,
                lastRetryAt: null,
                createdAt: '2026-09-01T00:00:00.000Z',
                userName: 'ผู้ซื้อ หนึ่ง',
                userEmail: 'one@example.test',
                courseTitle: null,
                bundleTitle: null,
              },
              {
                id: 'pay-2',
                userId: 'user-102',
                courseId: 'course-2',
                bundleId: null,
                amount: '1500.00',
                currency: 'THB',
                method: 'promptpay',
                status: 'verifying',
                itemTitle: 'Next.js 101',
                slipUrl: null,
                retryCount: 1,
                lastRetryAt: null,
                createdAt: '2026-09-01T01:00:00.000Z',
                userName: 'ผู้ซื้อ สอง',
                userEmail: 'two@example.test',
                courseTitle: null,
                bundleTitle: null,
              },
            ],
            summary: { verifying: 2, failed: 0, pending: 0 },
            pagination: { page: 1, pageSize: 50, total: 2, totalPages: 1 },
          }),
        ),
      );

      render(<AdminReconciliationPanel />);

      const payerLink = await screen.findByRole('link', { name: 'ผู้ซื้อ หนึ่ง' });
      expect(payerLink.getAttribute('href')).toBe('/admin/users/user-101');

      fireEvent.click(screen.getByRole('checkbox', { name: 'เลือกทุกรายการ' }));
      fireEvent.click(screen.getByRole('button', { name: 'ทำเครื่องหมายว่าล้มเหลว' }));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('2 รายการ')).toBeTruthy();
      expect(within(dialog).getByText(/2,490\.00/)).toBeTruthy();
    });

    it('excludes revoked enrollments from completed, in-progress, and average KPIs in CourseEnrollmentsView', () => {
      const data: CourseEnrollmentsData = {
        course: { id: 'course-1', title: 'TypeScript', slug: 'typescript' },
        totalLessons: 10,
        totalEnrollments: 3,
        page: 1,
        totalPages: 1,
        enrolledUsers: [
          {
            enrollmentId: 'e1',
            enrolledAt: '2026-09-01T00:00:00.000Z',
            progressPercent: 100,
            completedAt: '2026-09-05T00:00:00.000Z',
            revokedAt: '2026-09-10T00:00:00.000Z',
            userId: 'u1',
            userName: 'ผู้เรียนถูกถอนสิทธิ์',
            userEmail: 'revoked@example.test',
            userAvatar: null,
            completedLessons: 10,
          },
          {
            enrollmentId: 'e2',
            enrolledAt: '2026-09-02T00:00:00.000Z',
            progressPercent: 40,
            completedAt: null,
            revokedAt: null,
            userId: 'u2',
            userName: 'ผู้เรียนปกติ',
            userEmail: 'active@example.test',
            userAvatar: null,
            completedLessons: 4,
          },
        ],
      };

      render(<CourseEnrollmentsView data={data} />);

      const completedCard = screen.getByText('เรียนจบแล้ว').closest('[data-slot="card"]') as HTMLElement;
      expect(within(completedCard).getByText('0')).toBeTruthy();

      const inProgressCard = screen.getByText('กำลังเรียน', { selector: '[data-slot="card-description"]' }).closest('[data-slot="card"]') as HTMLElement;
      expect(within(inProgressCard).getByText('1')).toBeTruthy();

      const avgCard = screen.getByText('ความคืบหน้าเฉลี่ย').closest('[data-slot="card"]') as HTMLElement;
      expect(within(avgCard).getByText('40%')).toBeTruthy();
      expect(screen.getByText(/ถอนสิทธิ์แล้ว 1 คน/)).toBeTruthy();
    });
  });

  describe('AdminUserDetailPage operational safety & deduplication', () => {
    const baseUserPayload = {
      user: {
        id: 'learner-1',
        name: 'ผู้เรียนทดสอบ',
        email: 'learner@example.test',
        role: 'student',
        createdAt: '2026-09-01T00:00:00.000Z',
        lifecycleStatus: 'active',
        deactivatedAt: null,
      },
      enrollments: [
        {
          id: 'e-active',
          courseId: 'c-active',
          enrolledAt: '2026-09-02T00:00:00.000Z',
          progressPercent: 50,
          completedAt: null,
          revokedAt: null,
          courseTitle: 'Active Course',
          courseSlug: 'active-course',
          coursePrice: '990',
          courseImage: null,
        },
        {
          id: 'e-revoked',
          courseId: 'c-revoked',
          enrolledAt: '2026-09-01T00:00:00.000Z',
          progressPercent: 100,
          completedAt: '2026-09-03T00:00:00.000Z',
          revokedAt: '2026-09-04T00:00:00.000Z',
          courseTitle: 'Revoked Course',
          courseSlug: 'revoked-course',
          coursePrice: '1290',
          courseImage: null,
        },
      ],
      availableCourses: [
        { id: 'c-new', title: 'Docker Mastery', slug: 'docker-mastery', price: '1490' },
      ],
    };

    it('excludes revoked enrollments from metrics, deduplicates UI, requires confirm on grant & restore, labels revoke, and enforces certificate reason', async () => {
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/api/admin/users/learner-1/enrollments' && init?.method === 'POST') {
          return jsonResponse({ success: true });
        }
        if (url === '/api/admin/users/learner-1/enrollments') {
          return jsonResponse(baseUserPayload);
        }
        if (url.startsWith('/api/admin/payments?userId=learner-1')) {
          return jsonResponse({ payments: [] });
        }
        if (url === '/api/admin/certificates?userId=learner-1') {
          return jsonResponse({
            certificates: [
              {
                id: 'cert-1',
                certificateCode: 'MD-CERT-1',
                courseId: 'c-active',
                courseTitle: 'Active Course',
                issuedAt: '2026-09-05T00:00:00.000Z',
                revokedAt: null,
              },
            ],
          });
        }
        throw new Error(`unexpected ${url}`);
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminUserDetailPage />);
      await screen.findByText('MD-CERT-1');

      // Duplicate bottom section removed.
      expect(screen.queryByRole('heading', { level: 2, name: 'จัดการสิทธิ์คอร์ส' })).toBeNull();

      // Active-only metrics exclude the revoked completed enrollment.
      const summary = screen.getByLabelText('สรุปการเรียนของผู้ใช้');
      const enrolledCard = within(summary).getByText('คอร์สที่ลงทะเบียน').closest('[data-slot="card"]') as HTMLElement;
      expect(within(enrolledCard).getByText('1')).toBeTruthy();
      const completedCard = within(summary).getByText('เรียนจบ').closest('[data-slot="card"]') as HTMLElement;
      expect(within(completedCard).getByText('0')).toBeTruthy();

      // Revoke button has visible Thai label "ถอนสิทธิ์".
      const revokeBtn = screen.getByRole('button', { name: /ถอนสิทธิ์\s*คอร์ส Active Course/ });
      expect(revokeBtn.textContent).toContain('ถอนสิทธิ์');

      // Manual grant goes through "เพิ่มคอร์ส" dialog -> AdminConfirmActionDialog before POST.
      fireEvent.click(screen.getByRole('button', { name: 'เพิ่มคอร์ส' }));
      const addDialog = await screen.findByRole('dialog');
      fireEvent.click(within(addDialog).getByRole('button', { name: 'เพิ่มสิทธิ์' }));
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);

      const grantConfirm = await screen.findByRole('alertdialog');
      expect(within(grantConfirm).getByText('ยืนยันการเพิ่มสิทธิ์เข้าเรียน')).toBeTruthy();
      fireEvent.click(within(grantConfirm).getByRole('button', { name: 'ยืนยันเพิ่มสิทธิ์' }));
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/admin/users/learner-1/enrollments',
          expect.objectContaining({ method: 'POST', body: JSON.stringify({ courseId: 'c-new' }) }),
        );
      });
      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect((screen.getByRole('button', { name: /คืนสิทธิ์\s*คอร์ส Revoked Course/ }) as HTMLButtonElement).disabled).toBe(false);
      });

      // Restore revoked enrollment requires AdminConfirmActionDialog before POST.
      const postCountBeforeRestore = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').length;
      fireEvent.click(screen.getByRole('button', { name: /คืนสิทธิ์\s*คอร์ส Revoked Course/ }));
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(postCountBeforeRestore);

      const restoreConfirm = await screen.findByRole('alertdialog');
      expect(within(restoreConfirm).getByText('ยืนยันการคืนสิทธิ์เรียน')).toBeTruthy();
      fireEvent.click(within(restoreConfirm).getByRole('button', { name: 'ยืนยันคืนสิทธิ์' }));
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/admin/users/learner-1/enrollments',
          expect.objectContaining({ method: 'POST', body: JSON.stringify({ courseId: 'c-revoked' }) }),
        );
      });

      // Certificate revocation requires non-empty reason.
      fireEvent.click(screen.getByRole('button', { name: 'เพิกถอน ใบรับรอง MD-CERT-1' }));
      const certDialog = await screen.findByRole('dialog');
      const confirmRevokeCert = within(certDialog).getByRole('button', { name: 'ยืนยันการเพิกถอน' }) as HTMLButtonElement;
      expect(confirmRevokeCert.disabled).toBe(true);
      fireEvent.change(within(certDialog).getByLabelText('เหตุผลการเพิกถอน'), { target: { value: '   ' } });
      expect(confirmRevokeCert.disabled).toBe(true);
      fireEvent.change(within(certDialog).getByLabelText('เหตุผลการเพิกถอน'), { target: { value: 'ออกให้ผิดพลาด' } });
      expect(confirmRevokeCert.disabled).toBe(false);
    });

    it('shows an explicit AdminErrorState in the certificates card when history fails to load', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url === '/api/admin/users/learner-1/enrollments') return jsonResponse(baseUserPayload);
          return jsonResponse({ error: 'down' }, 500);
        }),
      );

      render(<AdminUserDetailPage />);
      expect(await screen.findByText('โหลดรายการใบรับรองไม่สำเร็จ')).toBeTruthy();
      const certSection = screen.getByRole('heading', { level: 2, name: 'ใบรับรอง' }).closest('[data-slot="card"]') as HTMLElement;
      expect(within(certSection).getByRole('button', { name: 'ลองใหม่' })).toBeTruthy();
    });
  });

  describe('Reviews & Bundles external link safety and semantic star token', () => {
    it('uses rel="noopener noreferrer" and semantic warning token on reviews page', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          jsonResponse({
            reviews: [
              {
                id: 'rev-1',
                rating: 5,
                comment: 'สอนเข้าใจง่ายมาก',
                displayName: 'ผู้เรียน',
                isVerified: true,
                isHidden: false,
                createdAt: '2026-09-01T00:00:00.000Z',
                userId: 'u1',
                courseId: 'c1',
                userName: 'ผู้เรียน',
                userEmail: 'u1@example.test',
                courseTitle: 'React 101',
                courseSlug: 'react-101',
                courseStatus: 'published',
              },
            ],
            courses: [],
            stats: { total: 1, avgRating: 5, hidden: 0, verified: 1 },
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
        ),
      );

      const { container } = render(<AdminReviewsPage />);
      const courseLink = await screen.findByRole('link', { name: 'ดูหน้าคอร์ส' });
      expect(courseLink.getAttribute('rel')).toBe('noopener noreferrer');
      expect(container.innerHTML).not.toContain('fill-amber-500');
      expect(container.innerHTML).toContain('text-[var(--color-warning-strong)]');
    });

    it('uses rel="noopener noreferrer" on published bundle sales link', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          if (String(input) === '/api/admin/courses') return jsonResponse({ courses: [] });
          return jsonResponse({
            bundles: [
              {
                id: 'b1',
                title: 'Fullstack Pack',
                slug: 'fullstack-pack',
                description: null,
                thumbnailUrl: null,
                price: '2990',
                status: 'published',
                courses: [],
                courseCount: 2,
                totalOriginalPrice: 3980,
                discount: 25,
                createdAt: '2026-09-01T00:00:00.000Z',
              },
            ],
          });
        }),
      );

      render(<AdminBundlesPage />);
      const saleLink = await screen.findByRole('link', { name: 'ดูหน้าขาย' });
      expect(saleLink.getAttribute('rel')).toBe('noopener noreferrer');
    });
  });
});
