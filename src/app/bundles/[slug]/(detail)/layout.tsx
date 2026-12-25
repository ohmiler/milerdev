import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';

import { readBundleDetail } from './lookup';

/**
 * Answers a link to an unknown bundle with a real HTTP 404. The check sits above loading.tsx because the
 * status is already sent as 200 once the loading screen streams. The payment return pages stay outside this
 * route group: a buyer whose bundle has since been unpublished must still reach their payment.
 */
export default async function BundleDetailLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!(await readBundleDetail(slug))) notFound();
  return children;
}
