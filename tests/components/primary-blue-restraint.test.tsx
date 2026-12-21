// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/courses/admin-lifecycle-client', () => ({ transitionAdminCourse: vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ showToast: vi.fn() }));
vi.mock('@/components/layout/Navbar', () => ({ default: () => <div data-layout="navbar" /> }));
vi.mock('@/components/layout/Footer', () => ({ default: () => <div data-layout="footer" /> }));

import CertificateCollection from '@/app/dashboard/certificates/CertificateCollection';
import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import AdminCoursesTable, { type Course } from '@/components/admin/AdminCoursesTable';

const sampleCourse: Course = {
  id: 'course-1',
  title: 'TypeScript Production',
  slug: 'typescript-production',
  description: null,
  price: '1490.00',
  promoPrice: null,
  promoStartsAt: null,
  promoEndsAt: null,
  status: 'published',
  thumbnailUrl: 'https://cdn.example.test/ts.jpg',
  createdAt: '2026-09-01T00:00:00.000Z',
  lessonCount: 10,
  enrollmentCount: 5,
};

describe('Design System v2 primary-blue restraint (FE-017)', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('styles active LearnerAccountShell navigation with soft secondary surface instead of solid bg-primary', () => {
    render(
      <LearnerAccountShell current="certificates" title="ใบรับรองของฉัน" description="รายการใบรับรอง">
        <div>content</div>
      </LearnerAccountShell>,
    );

    const accountNav = screen.getByRole('navigation', { name: 'เมนูบัญชีสมาชิก' });
    const activeLink = within(accountNav).getByRole('link', { current: 'page' });
    expect(activeLink.className).toContain('bg-secondary');
    expect(activeLink.className).toContain('text-secondary-foreground');
    expect(activeLink.className).not.toContain('bg-primary');
  });

  it('reserves primary button style for missing certificate claim CTA and demotes active/revoked rows', () => {
    render(
      <CertificateCollection
        initialData={{
          summary: { activeCount: 1, revokedCount: 1, missingCount: 1, hasEnrollment: true },
          items: [
            {
              kind: 'active',
              code: 'CERT-ACTIVE',
              recipientName: 'สมชาย',
              courseTitle: 'คอร์สที่ใช้งานได้',
              courseSlug: 'active-course',
              completedAt: '2026-08-01T00:00:00.000Z',
              issuedAt: '2026-08-01T00:00:00.000Z',
            },
            {
              kind: 'revoked',
              code: 'CERT-REVOKED',
              recipientName: 'สมชาย',
              courseTitle: 'คอร์สที่ถูกเพิกถอน',
              courseSlug: 'revoked-course',
              completedAt: '2026-08-01T00:00:00.000Z',
              issuedAt: '2026-08-01T00:00:00.000Z',
            },
            {
              kind: 'missing',
              courseTitle: 'คอร์สรอออกใบรับรอง',
              courseSlug: 'missing-course',
              completedAt: '2026-08-01T00:00:00.000Z',
            },
          ],
        }}
      />,
    );

    const verifyLinks = screen.getAllByRole('link', { name: 'ตรวจสอบใบรับรอง' });
    const activeLink = verifyLinks.find((el) => el.getAttribute('href') === '/certificate/CERT-ACTIVE');
    const revokedLink = verifyLinks.find((el) => el.getAttribute('href') === '/certificate/CERT-REVOKED');
    const claimButton = screen.getByRole('button', { name: 'ตรวจสอบและออกใบรับรอง' });

    expect(activeLink?.getAttribute('data-variant')).toBe('secondary');
    expect(revokedLink?.getAttribute('data-variant')).toBe('outline');
    expect(claimButton.getAttribute('data-variant')).toBe('default');
  });

  it('uses secondary for active status filter pill and outline for repeated row actions in AdminCoursesTable', () => {
    render(<AdminCoursesTable courses={[sampleCourse]} />);

    const filterGroup = screen.getByRole('group', { name: 'กรองสถานะคอร์ส' });
    const activeTab = within(filterGroup).getByRole('button', { pressed: true });
    expect(activeTab.getAttribute('data-variant')).toBe('secondary');

    const row = within(screen.getAllByRole('table')[0]).getAllByRole('row')[1];
    const rowAction = within(row).getByRole('link', { name: 'จัดบทเรียน' });
    expect(rowAction.getAttribute('data-variant')).toBe('outline');
  });
});
