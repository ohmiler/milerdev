// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toastMock = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ showToast: toastMock.showToast }));
vi.mock('@/components/admin/ImageUpload', () => ({ default: () => <div data-testid="image-upload" /> }));

import AdminAuditLogsPage from '@/app/admin/audit-logs/page';
import AdminBundlesPage from '@/app/admin/bundles/page';
import AdminReviewsPage from '@/app/admin/reviews/page';

const jsonResponse = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Secondary admin pages error and retry states', () => {
  it('shows load error with retry and shows error toast when toggleHidden fails on AdminReviewsPage', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'โหลดรีวิวไม่สำเร็จ' }, 500))
      .mockResolvedValueOnce(
        jsonResponse({
          reviews: [
            {
              id: 'rev-1',
              rating: 5,
              comment: 'ดีมาก',
              displayName: 'ผู้เรียนทดสอบ',
              isVerified: true,
              isHidden: false,
              createdAt: '2026-01-01T00:00:00.000Z',
              userId: 'user-1',
              courseId: 'course-1',
              userName: 'ผู้เรียนทดสอบ',
              userEmail: 'learner@example.com',
              courseTitle: 'คอร์สทดสอบ',
              courseSlug: 'test-course',
              courseStatus: 'published',
            },
          ],
          courses: [],
          stats: { total: 1, avgRating: 5, hidden: 0, verified: 1 },
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ error: 'บันทึกสถานะรีวิวไม่สำเร็จ' }, 500));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    render(<AdminReviewsPage />);

    expect(await screen.findByText('โหลดรีวิวไม่สำเร็จ')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));

    expect(await screen.findByText('ผู้เรียนทดสอบ')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'ซ่อนรีวิว' }));

    await waitFor(() => {
      expect(toastMock.showToast).toHaveBeenCalledWith('บันทึกสถานะรีวิวไม่สำเร็จ', 'error');
    });
  });

  it('shows load error with retry on AdminBundlesPage', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/admin/courses') return Promise.resolve(jsonResponse({ courses: [] }));
      if (fetchMock.mock.calls.filter(([u]) => u === '/api/admin/bundles').length === 1) {
        return Promise.resolve(jsonResponse({ error: 'โหลดชุดคอร์สไม่สำเร็จ' }, 500));
      }
      return Promise.resolve(
        jsonResponse({
          bundles: [
            {
              id: 'bundle-1',
              title: 'Full-Stack Bundle',
              slug: 'full-stack-bundle',
              description: 'รวมคอร์สครบชุด',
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
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    render(<AdminBundlesPage />);

    expect(await screen.findByText('โหลดชุดคอร์สไม่สำเร็จ')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));

    expect(await screen.findByText('Full-Stack Bundle')).toBeTruthy();
  });

  it('shows load error with retry on AdminAuditLogsPage', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'โหลดบันทึกไม่สำเร็จ' }, 500))
      .mockResolvedValueOnce(
        jsonResponse({
          logs: [
            {
              id: 'log-1',
              userId: 'admin-1',
              action: 'update',
              entityType: 'course',
              entityId: 'course-1',
              oldValue: null,
              newValue: null,
              ipAddress: '127.0.0.1',
              createdAt: '2026-01-01T00:00:00.000Z',
              userName: 'แอดมินทดสอบ',
              userEmail: 'admin@example.com',
            },
          ],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          filters: { entityTypes: ['course'], actions: ['update'] },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    render(<AdminAuditLogsPage />);

    expect(await screen.findByText('โหลดบันทึกไม่สำเร็จ')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));

    expect(await screen.findByText('แอดมินทดสอบ')).toBeTruthy();
  });
});
