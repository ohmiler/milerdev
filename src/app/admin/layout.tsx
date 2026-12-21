import type { Metadata } from 'next';
import { requireAdminPage } from '@/lib/auth/admin-page';
import AdminShell from '@/components/admin/AdminShell';
import './admin-theme.css';

export const metadata: Metadata = {
  title: {
    default: 'จัดการระบบ',
    template: '%s | จัดการระบบ MilerDev',
  },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // This check covers the layout's own shell only. A layout does not gate its pages, so every
  // admin server page calls requireAdminPage() itself before reading data.
  const user = await requireAdminPage();
  const userName = user.name || user.email || 'Admin';

  return (
    <div className="admin-theme min-h-screen overflow-x-clip bg-muted">
      <AdminShell userName={userName}>{children}</AdminShell>
    </div>
  );
}
