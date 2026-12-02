import { redirect } from 'next/navigation';
import { requireAdminPage } from '@/lib/auth/admin-page';

export default async function AdminCertificatesRedirectPage() {
  await requireAdminPage();
  redirect('/admin/users');
}
