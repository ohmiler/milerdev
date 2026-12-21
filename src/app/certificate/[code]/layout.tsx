import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getCertificate } from './lookup';

/**
 * Validates certificate existence above loading.tsx so missing codes return a
 * true HTTP 404 before Suspense streaming flushes 200 OK headers.
 */
export default async function CertificateCodeLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const lookup = await getCertificate(code);
  if (lookup.kind === 'not_found') {
    notFound();
  }
  return children;
}
