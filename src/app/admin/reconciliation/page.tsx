import { redirect } from 'next/navigation';
import { requireAdminPage } from '@/lib/auth/admin-page';

export default async function AdminReconciliationRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const resolved = await searchParams;
  const params = new URLSearchParams({ tab: 'reconciliation' });
  const status = Array.isArray(resolved.status) ? resolved.status[0] : resolved.status;
  const q = Array.isArray(resolved.q) ? resolved.q[0] : resolved.q;
  if (status) params.set('status', status);
  if (q) params.set('q', q);
  redirect(`/admin/payments?${params.toString()}`);
}
