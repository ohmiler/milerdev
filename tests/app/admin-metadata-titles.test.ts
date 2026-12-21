import type { Metadata } from 'next';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth/admin-page', () => ({ requireAdminPage: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: {} }));

import { metadata as adminLayoutMetadata } from '@/app/admin/layout';
import { metadata as adminDashboardMetadata } from '@/app/admin/page';
import AdminAuditLogsLayout, { metadata as auditLogsMetadata } from '@/app/admin/audit-logs/layout';
import AdminBundlesLayout, { metadata as bundlesMetadata } from '@/app/admin/bundles/layout';
import { metadata as coursesMetadata } from '@/app/admin/courses/page';
import AdminNewCourseLayout, { metadata as newCourseMetadata } from '@/app/admin/courses/new/layout';
import AdminEditCourseLayout, { metadata as editCourseMetadata } from '@/app/admin/courses/[id]/edit/layout';
import { metadata as courseEnrollmentsMetadata } from '@/app/admin/courses/[id]/enrollments/page';
import AdminCourseLessonsLayout, { metadata as courseLessonsMetadata } from '@/app/admin/courses/[id]/lessons/layout';
import AdminEditLessonLayout, { metadata as editLessonMetadata } from '@/app/admin/lessons/[lessonId]/edit/layout';
import { metadata as lessonPresentMetadata } from '@/app/admin/lessons/[lessonId]/present/page';
import { metadata as lessonSlidesMetadata } from '@/app/admin/lessons/[lessonId]/slides/page';
import AdminPaymentsLayout, { metadata as paymentsMetadata } from '@/app/admin/payments/layout';
import AdminReportsLayout, { metadata as reportsMetadata } from '@/app/admin/reports/layout';
import AdminReviewsLayout, { metadata as reviewsMetadata } from '@/app/admin/reviews/layout';
import AdminUsersLayout, { metadata as usersMetadata } from '@/app/admin/users/layout';
import AdminUserDetailLayout, { metadata as userDetailMetadata } from '@/app/admin/users/[id]/layout';

function resolveTitleChain(chain: Array<Metadata['title']>): string {
  let stashedTemplate: string | null = '%s | MilerDev';
  let resolved = 'คอร์สเขียนโปรแกรมออนไลน์ภาษาไทย | MilerDev';

  for (const title of chain) {
    if (!title) continue;
    const applyTemplate = (value: string) =>
      stashedTemplate ? stashedTemplate.replace(/%s/g, value) : value;

    if (typeof title === 'string') {
      resolved = applyTemplate(title);
      stashedTemplate = null;
    } else {
      if ('default' in title && title.default) {
        resolved = applyTemplate(title.default);
      }
      if ('absolute' in title && title.absolute) {
        resolved = title.absolute;
      }
      stashedTemplate = 'template' in title && title.template ? title.template : null;
    }
  }

  return resolved;
}

describe('Admin route document titles (FE-015)', () => {
  it('sets a dedicated Thai title template and noindex robots directive on AdminLayout', () => {
    expect(adminLayoutMetadata.robots).toEqual({ index: false, follow: false });
    expect(adminLayoutMetadata.title).toEqual({
      default: 'จัดการระบบ',
      template: '%s | จัดการระบบ MilerDev',
    });
  });

  it('resolves unique descriptive Thai titles for all 16 rendering admin routes', () => {
    const routes: Array<{ route: string; chain: Array<Metadata['title']> }> = [
      { route: '/admin', chain: [adminDashboardMetadata.title] },
      { route: '/admin/courses', chain: [adminLayoutMetadata.title, coursesMetadata.title] },
      { route: '/admin/courses/new', chain: [adminLayoutMetadata.title, newCourseMetadata.title] },
      { route: '/admin/courses/[id]/edit', chain: [adminLayoutMetadata.title, editCourseMetadata.title] },
      { route: '/admin/courses/[id]/enrollments', chain: [adminLayoutMetadata.title, courseEnrollmentsMetadata.title] },
      { route: '/admin/courses/[id]/lessons', chain: [adminLayoutMetadata.title, courseLessonsMetadata.title] },
      { route: '/admin/lessons/[lessonId]/edit', chain: [adminLayoutMetadata.title, editLessonMetadata.title] },
      { route: '/admin/lessons/[lessonId]/present', chain: [adminLayoutMetadata.title, lessonPresentMetadata.title] },
      { route: '/admin/lessons/[lessonId]/slides', chain: [adminLayoutMetadata.title, lessonSlidesMetadata.title] },
      { route: '/admin/audit-logs', chain: [adminLayoutMetadata.title, auditLogsMetadata.title] },
      { route: '/admin/bundles', chain: [adminLayoutMetadata.title, bundlesMetadata.title] },
      { route: '/admin/payments', chain: [adminLayoutMetadata.title, paymentsMetadata.title] },
      { route: '/admin/reports', chain: [adminLayoutMetadata.title, reportsMetadata.title] },
      { route: '/admin/reviews', chain: [adminLayoutMetadata.title, reviewsMetadata.title] },
      { route: '/admin/users', chain: [adminLayoutMetadata.title, usersMetadata.title] },
      { route: '/admin/users/[id]', chain: [adminLayoutMetadata.title, usersMetadata.title, userDetailMetadata.title] },
    ];

    const resolvedTitles = routes.map(({ route, chain }) => ({
      route,
      title: resolveTitleChain(chain),
    }));

    for (const { route, title } of resolvedTitles) {
      expect(title, `${route} should end with admin suffix`).toMatch(/^.+ \| จัดการระบบ MilerDev$/);
      expect(title, `${route} should not use storefront title`).not.toContain('คอร์สเขียนโปรแกรมออนไลน์ภาษาไทย');
    }

    const uniqueTitles = new Set(resolvedTitles.map((entry) => entry.title));
    expect(uniqueTitles.size).toBe(routes.length);
  });

  it('keeps segment metadata layouts as transparent children wrappers', () => {
    const sentinel = 'child-node';
    const layouts = [
      AdminAuditLogsLayout,
      AdminBundlesLayout,
      AdminNewCourseLayout,
      AdminEditCourseLayout,
      AdminCourseLessonsLayout,
      AdminEditLessonLayout,
      AdminPaymentsLayout,
      AdminReportsLayout,
      AdminReviewsLayout,
      AdminUsersLayout,
      AdminUserDetailLayout,
    ];

    for (const Layout of layouts) {
      expect(Layout({ children: sentinel })).toBe(sentinel);
    }
  });
});
