import { redirect } from 'next/navigation';
import { requireAdminPage } from '@/lib/auth/admin-page';

export default async function AdminEnrollmentsRedirectPage() {
  await requireAdminPage();
  redirect('/admin/users');
}
