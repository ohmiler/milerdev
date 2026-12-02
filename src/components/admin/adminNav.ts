export type AdminNavLink = {
  href: string;
  label: string;
  icon: string;
  exact?: boolean;
};

export const adminPrimaryLinks: AdminNavLink[] = [
  { href: '/admin', label: 'ภาพรวม', icon: 'dashboard', exact: true },
  { href: '/admin/courses', label: 'คอร์ส', icon: 'courses' },
  { href: '/admin/bundles', label: 'ชุดคอร์ส', icon: 'bundles' },
  { href: '/admin/payments', label: 'การชำระเงิน', icon: 'payments' },
  { href: '/admin/users', label: 'ผู้เรียน', icon: 'users' },
];

export const adminSecondaryLinkGroups: Array<{ title: string; items: AdminNavLink[] }> = [
  {
    title: 'คุณภาพและยอดขาย',
    items: [
      { href: '/admin/reviews', label: 'รีวิว', icon: 'reviews' },
      { href: '/admin/reports', label: 'รายงาน', icon: 'reports' },
    ],
  },
];

export const adminAllLinks = [
  ...adminPrimaryLinks,
  ...adminSecondaryLinkGroups.flatMap((group) => group.items),
];

const hiddenRouteTitles: Array<{ prefix: string; label: string }> = [
  { prefix: '/admin/audit-logs', label: 'บันทึกกิจกรรม' },
  { prefix: '/admin/media', label: 'สื่อ' },
];

export function isAdminNavActive(pathname: string, link: AdminNavLink) {
  if (link.exact) return pathname === link.href;
  return pathname === link.href || pathname.startsWith(`${link.href}/`);
}

export function getAdminNavTitle(pathname: string) {
  const exactMatch = adminAllLinks.find((link) => pathname === link.href);
  if (exactMatch) return exactMatch.label;

  const activeMatch = adminAllLinks.find((link) => isAdminNavActive(pathname, link));
  if (activeMatch) return activeMatch.label;

  const hiddenMatch = hiddenRouteTitles.find(
    (route) => pathname === route.prefix || pathname.startsWith(`${route.prefix}/`),
  );
  return hiddenMatch?.label || 'ผู้ดูแลระบบ';
}
