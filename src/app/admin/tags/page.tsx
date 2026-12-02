import { redirect } from 'next/navigation';
import { requireAdminPage } from '@/lib/auth/admin-page';

export default async function AdminTagsRedirectPage() {
  await requireAdminPage();
  redirect('/admin/courses');
}
