// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  searchParams: new URLSearchParams(),
  params: { id: 'course-1' },
}));
const toastMock = vi.hoisted(() => ({ showToast: vi.fn() }));
const sessionMock = vi.hoisted(() => ({
  data: { user: { id: 'admin-self', role: 'admin' } },
  status: 'authenticated',
}));

vi.mock('@/lib/auth-client', () => ({
  useSession: () => sessionMock,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: navMock.push,
    replace: navMock.replace,
    refresh: navMock.refresh,
  }),
  useSearchParams: () => navMock.searchParams,
  useParams: () => navMock.params,
}));
vi.mock('@/components/ui/Toast', () => ({ showToast: toastMock.showToast }));
vi.mock('@/components/admin/RichTextEditor', () => ({ default: () => <div data-testid="rich-text-editor" /> }));
vi.mock('@/components/admin/ImageUpload', () => ({ default: () => <div data-testid="image-upload" /> }));
vi.mock('@/components/admin/TagSelector', () => ({ default: () => <div data-testid="tag-selector" /> }));
vi.mock('@/components/admin/DraggableLessonList', () => ({
  default: ({ lessons }: { lessons: Array<{ id: string; title: string }> }) => (
    <div data-testid="lesson-list">
      {lessons.map((lesson) => (
        <div key={lesson.id}>{lesson.title}</div>
      ))}
    </div>
  ),
}));

import AdminBundlesPage from '@/app/admin/bundles/page';
import EditCoursePage from '@/app/admin/courses/[id]/edit/page';
import ManageLessonsPage from '@/app/admin/courses/[id]/lessons/page';
import AdminPaymentsPage from '@/app/admin/payments/page';
import AdminReportsPage from '@/app/admin/reports/page';
import AdminUsersPage from '@/app/admin/users/page';
import { AdminRetryButton } from '@/components/admin/AdminRetryButton';
import { AdminConfirmActionDialog } from '@/components/admin/ui/AdminConfirmActionDialog';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('W1.5 Admin high-risk guards and error handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navMock.searchParams = new URLSearchParams();
    navMock.params = { id: 'course-1' };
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

  describe('AdminUsersPage bulk confirmation & modal error persistence', () => {
    const sampleUsers = [
      {
        id: 'user-1',
        name: 'สมชาย นักเรียน',
        email: 'somchai@example.com',
        role: 'student' as const,
        createdAt: '2026-01-10T00:00:00.000Z',
        enrollmentCount: 2,
        lifecycleStatus: 'active' as const,
        deactivatedAt: null,
      },
      {
        id: 'user-2',
        name: 'แอดมิน หลัก',
        email: 'admin@example.com',
        role: 'admin' as const,
        createdAt: '2026-01-01T00:00:00.000Z',
        enrollmentCount: 0,
        lifecycleStatus: 'inactive' as const,
        deactivatedAt: '2026-02-01T00:00:00.000Z',
      },
    ];

    function usersListResponse() {
      return jsonResponse({
        users: sampleUsers,
        stats: { total: 2, active: 1, inactive: 1, admins: 1, instructors: 0, students: 1 },
        pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
      });
    }

    it('requires AdminConfirmActionDialog with admin-privilege warning before bulk promoting to admin', async () => {
      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/api/admin/users/bulk' && init?.method === 'POST') {
          return jsonResponse({ changedCount: 1, skippedCount: 0, users: [] });
        }
        return usersListResponse();
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminUsersPage />);
      await screen.findByText('สมชาย นักเรียน');

      fireEvent.click(screen.getByRole('checkbox', { name: 'เลือก สมชาย นักเรียน' }));
      fireEvent.change(screen.getByLabelText('เลือกการดำเนินการแบบกลุ่ม'), { target: { value: 'updateRole' } });
      fireEvent.change(screen.getByLabelText('บทบาทใหม่'), { target: { value: 'admin' } });
      fireEvent.click(screen.getByRole('button', { name: 'ดำเนินการ' }));

      // Bulk API must NOT be called before confirming inside the modal.
      expect(fetchMock.mock.calls.some(([url]) => String(url) === '/api/admin/users/bulk')).toBe(false);

      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText('ยืนยันการมอบสิทธิ์ผู้ดูแลระบบแบบกลุ่ม')).toBeTruthy();
      expect(within(dialog).getByText(/สิทธิ์ระดับผู้ดูแลระบบ \(admin\)/)).toBeTruthy();
      expect(within(dialog).getByText(/1 บัญชี/)).toBeTruthy();

      fireEvent.click(within(dialog).getByRole('button', { name: 'ยืนยันมอบสิทธิ์ผู้ดูแล' }));

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/admin/users/bulk',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              action: 'updateRole',
              userIds: ['user-1'],
              data: { role: 'admin' },
            }),
          }),
        );
      });
    });

    it('requires confirmation before bulk reactivate and keeps LAST_ACTIVE_ADMIN errors visible inside the dialog', async () => {
      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/api/admin/users/bulk' && init?.method === 'POST') {
          return jsonResponse(
            { error: 'ต้องมีผู้ดูแลที่ใช้งานได้อย่างน้อยหนึ่งบัญชี', code: 'LAST_ACTIVE_ADMIN' },
            400,
          );
        }
        return usersListResponse();
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminUsersPage />);
      await screen.findByText('แอดมิน หลัก');

      fireEvent.click(screen.getByRole('checkbox', { name: 'เลือก แอดมิน หลัก' }));
      fireEvent.change(screen.getByLabelText('เลือกการดำเนินการแบบกลุ่ม'), { target: { value: 'reactivate' } });
      fireEvent.click(screen.getByRole('button', { name: 'ดำเนินการ' }));

      expect(fetchMock.mock.calls.some(([url]) => String(url) === '/api/admin/users/bulk')).toBe(false);

      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText('เปิดใช้งานบัญชีที่เลือก')).toBeTruthy();
      fireEvent.click(within(dialog).getByRole('button', { name: 'ยืนยันเปิดใช้งาน' }));

      // Modal stays open and displays the server error instead of dismissing into a transient toast.
      expect(await within(dialog).findByText('ต้องมีผู้ดูแลที่ใช้งานได้อย่างน้อยหนึ่งบัญชี')).toBeTruthy();
      expect(screen.getByRole('alertdialog')).toBeTruthy();
    });

    it('hides the password reset menu action for self and admin rows while keeping it for students and instructors', async () => {
      const user = userEvent.setup();
      const rows = [
        ...sampleUsers,
        {
          id: 'admin-self',
          name: 'แอดมิน ตัวเอง',
          email: 'self@example.com',
          role: 'admin' as const,
          createdAt: '2026-01-02T00:00:00.000Z',
          enrollmentCount: 0,
          lifecycleStatus: 'active' as const,
          deactivatedAt: null,
        },
        {
          id: 'instructor-1',
          name: 'ผู้สอน หลัก',
          email: 'instructor@example.com',
          role: 'instructor' as const,
          createdAt: '2026-01-03T00:00:00.000Z',
          enrollmentCount: 1,
          lifecycleStatus: 'active' as const,
          deactivatedAt: null,
        },
      ];
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
        users: rows,
        stats: { total: 4, active: 3, inactive: 1, admins: 2, instructors: 1, students: 1 },
        pagination: { page: 1, limit: 20, total: 4, totalPages: 1 },
      })));

      render(<AdminUsersPage />);
      await screen.findByText('สมชาย นักเรียน');

      await user.click(screen.getByRole('button', { name: 'จัดการเพิ่มเติม: สมชาย นักเรียน' }));
      expect(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'ตั้งรหัสผ่านใหม่' })).toBeTruthy();
      await user.keyboard('{Escape}');

      await user.click(screen.getByRole('button', { name: 'จัดการเพิ่มเติม: ผู้สอน หลัก' }));
      expect(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'ตั้งรหัสผ่านใหม่' })).toBeTruthy();
      await user.keyboard('{Escape}');

      await user.click(screen.getByRole('button', { name: 'จัดการเพิ่มเติม: แอดมิน หลัก' }));
      expect(within(await screen.findByRole('menu')).queryByRole('menuitem', { name: 'ตั้งรหัสผ่านใหม่' })).toBeNull();
      await user.keyboard('{Escape}');

      await user.click(screen.getByRole('button', { name: 'จัดการเพิ่มเติม: แอดมิน ตัวเอง' }));
      expect(within(await screen.findByRole('menu')).queryByRole('menuitem', { name: 'ตั้งรหัสผ่านใหม่' })).toBeNull();
    });
  });

  describe('AdminPaymentsPage refund dialog, stale-row lock & upfront pending badge', () => {
    const sampleStripePayment = {
      id: 'pay-stripe-001',
      amount: '2990.00',
      currency: 'THB',
      method: 'stripe' as const,
      status: 'completed' as const,
      stripePaymentId: 'pi_123',
      slipUrl: null,
      createdAt: '2026-09-01T10:00:00.000Z',
      userId: 'user-1',
      courseId: 'course-1',
      bundleId: null,
      userName: 'นภา ผู้ซื้อ',
      userEmail: 'napa@example.com',
      courseTitle: 'Next.js Production Mastery',
      bundleTitle: null,
      itemTitle: null,
    };

    it('fetches pending PromptPay reconciliation count upfront and displays the badge on initial load', async () => {
      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/admin/reconciliation')) {
          return jsonResponse({
            payments: [],
            summary: { verifying: 4, failed: 1, pending: 2 },
            pagination: { page: 1, pageSize: 50, total: 4, totalPages: 1 },
          });
        }
        return jsonResponse({
          payments: [sampleStripePayment],
          stats: { total: 1, pending: 0, completed: 1, failed: 0, refunded: 0, totalRevenue: 2990 },
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminPaymentsPage />);

      const reconciliationTab = await screen.findByRole('tab', { name: /รอตรวจสลิป/ });
      expect(await within(reconciliationTab).findByText('4')).toBeTruthy();
      expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/admin/reconciliation'))).toBe(true);
    });

    it('shows payer, method, item, THB amount, and refund consequences in the status-change confirmation dialog', async () => {
      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/admin/reconciliation')) {
          return jsonResponse({
            payments: [],
            summary: { verifying: 0, failed: 0, pending: 0 },
            pagination: { page: 1, pageSize: 50, total: 0, totalPages: 1 },
          });
        }
        return jsonResponse({
          payments: [sampleStripePayment],
          stats: { total: 1, pending: 0, completed: 1, failed: 0, refunded: 0, totalRevenue: 2990 },
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminPaymentsPage />);
      const select = await screen.findByRole('combobox', { name: 'เปลี่ยนสถานะธุรกรรม pay-stripe-001' });

      fireEvent.change(select, { target: { value: 'refunded' } });

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('นภา ผู้ซื้อ')).toBeTruthy();
      expect(within(dialog).getByText('napa@example.com')).toBeTruthy();
      expect(within(dialog).getByText('Stripe')).toBeTruthy();
      expect(within(dialog).getByText('Next.js Production Mastery')).toBeTruthy();
      expect(within(dialog).getByText(/2,990\.00/)).toBeTruthy();
      expect(within(dialog).getByText(/เป็นสถานะสิ้นสุด ไม่สามารถย้อนกลับ/)).toBeTruthy();
      expect(within(dialog).getByText(/ถอนสิทธิ์เข้าถึงคอร์สหรือชุดคอร์ส/)).toBeTruthy();
      expect(within(dialog).getByText(/ไม่ได้คืนเงินอัตโนมัติใน Stripe/)).toBeTruthy();
    });

    it('disables row status dropdowns when a refresh fails and stale rows remain on screen', async () => {
      let paymentAttempts = 0;
      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/admin/reconciliation')) {
          return jsonResponse({
            payments: [],
            summary: { verifying: 0, failed: 0, pending: 0 },
            pagination: { page: 1, pageSize: 50, total: 0, totalPages: 1 },
          });
        }
        paymentAttempts += 1;
        if (paymentAttempts === 1) {
          return jsonResponse({
            payments: [sampleStripePayment],
            stats: { total: 1, pending: 0, completed: 1, failed: 0, refunded: 0, totalRevenue: 2990 },
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          });
        }
        return jsonResponse({ error: 'ฐานข้อมูลไม่ตอบสนอง' }, 500);
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminPaymentsPage />);
      const select = (await screen.findByRole('combobox', {
        name: 'เปลี่ยนสถานะธุรกรรม pay-stripe-001',
      })) as HTMLSelectElement;
      expect(select.disabled).toBe(false);

      fireEvent.click(screen.getByRole('button', { name: 'รีเฟรช' }));

      expect(await screen.findByText(/ข้อมูลด้านล่างอาจไม่เป็นปัจจุบัน/)).toBeTruthy();
      expect(select.disabled).toBe(true);
    });
  });

  describe('AdminReportsPage CSV export !res.ok guard', () => {
    it('surfaces server error JSON and does not download a blob when CSV export returns non-OK', async () => {
      const blobSpy = vi.fn();
      const createObjectURLSpy = vi.fn(() => 'blob:mock-url');
      vi.stubGlobal('URL', { ...window.URL, createObjectURL: createObjectURLSpy, revokeObjectURL: vi.fn() });

      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/admin/reports/export')) {
          return {
            ok: false,
            status: 500,
            json: async () => ({ error: 'เกิดข้อผิดพลาดในการส่งออกข้อมูล' }),
            blob: blobSpy,
          } as unknown as Response;
        }
        return jsonResponse({
          overview: { totalRevenue: 5000, totalTransactions: 2, totalUsers: 10, totalEnrollments: 4, totalCourses: 3 },
          recentStats: { newUsers: 2, newEnrollments: 1, revenue: 1500 },
          monthlyRevenue: [],
          revenueByCourse: [],
          revenueByBundle: [],
          paymentMethods: [],
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminReportsPage />);
      await screen.findByText('รายงานยอดขายและส่งออกข้อมูล');

      const exportTab = screen.getByRole('tab', { name: 'ส่งออกข้อมูล (CSV)' });
      fireEvent.mouseDown(exportTab, { button: 0 });
      fireEvent.click(exportTab);
      const downloadButtons = await screen.findAllByRole('button', { name: 'ดาวน์โหลด CSV' });
      fireEvent.click(downloadButtons[0]);

      expect(await screen.findByText('ส่งออกไฟล์ CSV ไม่สำเร็จ')).toBeTruthy();
      expect(screen.getByText('เกิดข้อผิดพลาดในการส่งออกข้อมูล')).toBeTruthy();
      expect(toastMock.showToast).toHaveBeenCalledWith('เกิดข้อผิดพลาดในการส่งออกข้อมูล', 'error');
      expect(blobSpy).not.toHaveBeenCalled();
      expect(createObjectURLSpy).not.toHaveBeenCalled();
    });
  });

  describe('ManageLessonsPage mutually exclusive loading / error / empty / data states', () => {
    it('renders AdminErrorState without AdminEmptyState on initial load failure and recovers on retry', async () => {
      let lessonAttempts = 0;
      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/admin/courses/course-1/lessons') {
          lessonAttempts += 1;
          if (lessonAttempts === 1) {
            return jsonResponse({ error: 'โหลดบทเรียนไม่สำเร็จ' }, 500);
          }
          return jsonResponse({ lessons: [], sections: [] });
        }
        return jsonResponse({ course: { slug: 'react-101', status: 'draft' } });
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<ManageLessonsPage />);

      expect(await screen.findByText('โหลดบทเรียนไม่สำเร็จ')).toBeTruthy();
      expect(screen.queryByText('ยังไม่มีบทเรียน')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));

      expect(await screen.findByText('ยังไม่มีบทเรียน')).toBeTruthy();
      expect(screen.queryByText('โหลดบทเรียนไม่สำเร็จ')).toBeNull();
    });
  });

  describe('EditCoursePage reload retry, AdminRetryButton, Bundles archived label & ConfirmDialog tint', () => {
    it('re-fetches course data via useLoad reload() when clicking retry on EditCoursePage', async () => {
      let attempts = 0;
      const fetchMock = vi.fn().mockImplementation(async () => {
        attempts += 1;
        if (attempts === 1) {
          return jsonResponse({ error: 'โหลดข้อมูลคอร์สไม่สำเร็จ' }, 500);
        }
        return jsonResponse({
          course: {
            id: 'course-1',
            title: 'TypeScript สำหรับงานจริง',
            slug: 'ts-real-world',
            description: 'เนื้อหา',
            price: '1990',
            status: 'draft',
          },
          instructorOptions: [],
          prerequisiteOptions: [],
          tags: [],
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<EditCoursePage />);
      expect(await screen.findByText('โหลดข้อมูลคอร์สไม่สำเร็จ')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));

      expect(await screen.findByDisplayValue('TypeScript สำหรับงานจริง')).toBeTruthy();
      expect(attempts).toBe(2);
      expect(navMock.refresh).not.toHaveBeenCalled();
    });

    it('calls router.refresh() from AdminRetryButton', () => {
      render(<AdminRetryButton />);
      fireEvent.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }));
      expect(navMock.refresh).toHaveBeenCalledTimes(1);
    });

    it('labels archived courses as เก็บเข้าคลัง in AdminBundlesPage course selector', async () => {
      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/admin/courses') {
          return jsonResponse({
            courses: [
              { id: 'c1', title: 'คอร์สเก่าที่เก็บเข้าคลัง', price: '1000', status: 'archived' },
              { id: 'c2', title: 'คอร์สแบบร่าง', price: '1200', status: 'draft' },
            ],
          });
        }
        return jsonResponse({ bundles: [] });
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminBundlesPage />);
      const createButtons = await screen.findAllByRole('button', { name: 'สร้างชุดคอร์ส' });
      fireEvent.click(createButtons[0]);

      const dialog = await screen.findByRole('dialog');
      const archivedLabel = within(dialog).getByText('คอร์สเก่าที่เก็บเข้าคลัง').closest('label') as HTMLElement;
      expect(within(archivedLabel).getByText('เก็บเข้าคลัง')).toBeTruthy();
      expect(within(archivedLabel).queryByText('แบบร่าง')).toBeNull();
    });

    it('keeps AdminBundlesPage delete failure visible inside confirm dialog and shows toast on !res.ok', async () => {
      const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/api/admin/courses') {
          return jsonResponse({ courses: [] });
        }
        if (url === '/api/admin/bundles/bundle-1' && init?.method === 'DELETE') {
          return jsonResponse({ error: 'ไม่สามารถลบชุดคอร์สที่มีผู้ซื้อแล้ว' }, 400);
        }
        return jsonResponse({
          bundles: [
            {
              id: 'bundle-1',
              title: 'Full-Stack Bundle',
              slug: 'full-stack-bundle',
              description: null,
              thumbnailUrl: null,
              price: '1990',
              status: 'published',
              courses: [{ courseId: 'c1', courseTitle: 'React', coursePrice: '1500' }],
              courseCount: 1,
              totalOriginalPrice: 1500,
              discount: 0,
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      render(<AdminBundlesPage />);
      await screen.findByText('Full-Stack Bundle');

      fireEvent.click(screen.getByRole('button', { name: 'ลบ' }));
      const dialog = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'ลบชุดคอร์ส' }));

      expect(await within(dialog).findByText('ไม่สามารถลบชุดคอร์สที่มีผู้ซื้อแล้ว')).toBeTruthy();
      expect(toastMock.showToast).toHaveBeenCalledWith('ไม่สามารถลบชุดคอร์สที่มีผู้ซื้อแล้ว', 'error');
    });

    it('tints AlertDialogMedia destructive when destructive is true and keeps neutral when false', () => {
      const { rerender } = render(
        <AdminConfirmActionDialog
          open
          title="ยืนยันการลบ"
          description="ทดสอบ"
          confirmLabel="ลบ"
          destructive
          onConfirm={vi.fn()}
          onOpenChange={vi.fn()}
        />,
      );
      const destructiveMedia = document.querySelector('[data-slot="alert-dialog-media"]');
      expect(destructiveMedia?.className).toContain('bg-destructive-muted');
      expect(destructiveMedia?.className).toContain('text-destructive');

      rerender(
        <AdminConfirmActionDialog
          open
          title="ยืนยันการเปิดใช้งาน"
          description="ทดสอบ"
          confirmLabel="ยืนยัน"
          destructive={false}
          onConfirm={vi.fn()}
          onOpenChange={vi.fn()}
        />,
      );
      const neutralMedia = document.querySelector('[data-slot="alert-dialog-media"]');
      expect(neutralMedia?.className).not.toContain('bg-destructive-muted');
      expect(neutralMedia?.className).not.toContain('text-destructive');
    });
  });
});
