export type AdminNavLink = {
  href: string;
  label: string;
  icon: string;
  exact?: boolean;
  matchPrefixes?: string[];
};

export type AdminBreadcrumbItem = {
  label: string;
  href?: string;
};

export const adminPrimaryLinks: AdminNavLink[] = [
  { href: '/admin', label: 'ภาพรวม', icon: 'dashboard', exact: true },
  { href: '/admin/courses', label: 'คอร์ส', icon: 'courses', matchPrefixes: ['/admin/lessons'] },
  { href: '/admin/bundles', label: 'ชุดคอร์ส', icon: 'bundles' },
  { href: '/admin/payments', label: 'การชำระเงิน', icon: 'payments' },
  { href: '/admin/users', label: 'ผู้เรียน', icon: 'users' },
];

export const adminSecondaryLinkGroups: Array<{ title: string; items: AdminNavLink[] }> = [
  {
    title: 'คุณภาพและยอดขาย',
    items: [
      { href: '/admin/reviews', label: 'รีวิว', icon: 'reviews' },
      { href: '/admin/reports', label: 'รายงาน', icon: 'reports', matchPrefixes: ['/admin/audit-logs'] },
    ],
  },
];

export const adminAllLinks = [
  ...adminPrimaryLinks,
  ...adminSecondaryLinkGroups.flatMap((group) => group.items),
];

const hiddenRouteTitles: Array<{ prefix: string; label: string }> = [
  { prefix: '/admin/audit-logs', label: 'บันทึกกิจกรรมระบบ' },
];

function normalizePathname(pathname: string) {
  if (!pathname || pathname === '/') return '/admin';
  return pathname.replace(/\/+$/, '') || '/admin';
}

function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isAdminNavActive(pathname: string, link: AdminNavLink) {
  const normalized = normalizePathname(pathname);
  if (link.exact) return normalized === link.href;
  if (matchesPrefix(normalized, link.href)) return true;
  return Boolean(link.matchPrefixes?.some((prefix) => matchesPrefix(normalized, prefix)));
}

export function getAdminNavTitle(pathname: string) {
  const normalized = normalizePathname(pathname);
  const exactMatch = adminAllLinks.find((link) => normalized === link.href);
  if (exactMatch) return exactMatch.label;

  const hiddenMatch = hiddenRouteTitles.find((route) => matchesPrefix(normalized, route.prefix));
  if (hiddenMatch) return hiddenMatch.label;

  const activeMatch = adminAllLinks.find((link) => isAdminNavActive(normalized, link));
  if (activeMatch) return activeMatch.label;

  return 'ผู้ดูแลระบบ';
}

export function getAdminBreadcrumbs(pathname: string): AdminBreadcrumbItem[] {
  const normalized = normalizePathname(pathname);

  if (normalized === '/admin/courses/new') {
    return [{ label: 'คอร์ส', href: '/admin/courses' }, { label: 'สร้างคอร์ส' }];
  }
  if (/^\/admin\/courses\/[^/]+\/edit$/.test(normalized)) {
    return [{ label: 'คอร์ส', href: '/admin/courses' }, { label: 'แก้ไขคอร์ส' }];
  }
  if (/^\/admin\/courses\/[^/]+\/lessons$/.test(normalized)) {
    return [{ label: 'คอร์ส', href: '/admin/courses' }, { label: 'จัดการบทเรียน' }];
  }
  if (/^\/admin\/courses\/[^/]+\/enrollments$/.test(normalized)) {
    return [{ label: 'คอร์ส', href: '/admin/courses' }, { label: 'ผู้เรียนในคอร์ส' }];
  }
  if (/^\/admin\/lessons\/[^/]+\/edit$/.test(normalized)) {
    return [{ label: 'คอร์ส', href: '/admin/courses' }, { label: 'แก้ไขบทเรียน' }];
  }
  if (matchesPrefix(normalized, '/admin/lessons')) {
    return [{ label: 'คอร์ส', href: '/admin/courses' }, { label: 'บทเรียน' }];
  }
  if (/^\/admin\/users\/[^/]+$/.test(normalized)) {
    return [{ label: 'ผู้เรียน', href: '/admin/users' }, { label: 'รายละเอียด' }];
  }
  if (matchesPrefix(normalized, '/admin/audit-logs')) {
    return [{ label: 'รายงาน', href: '/admin/reports' }, { label: 'บันทึกกิจกรรมระบบ' }];
  }

  return [{ label: getAdminNavTitle(normalized) }];
}
