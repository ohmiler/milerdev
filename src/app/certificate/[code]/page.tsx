import MainContent from '@/components/layout/MainContent';
import { cache } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { BadgeCheck, CircleX } from 'lucide-react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import CertificateCard from '@/components/certificate/CertificateCard';
import {
  getPublicCertificateVerification,
  normalizeCertificateLookupCode,
  type PublicCertificateVerification,
} from '@/lib/certificates/credentials';
import { DEFAULT_OG_IMAGE } from '@/lib/content/seo';
import { readNavbarSession } from '@/lib/navbar-session';
import {
  checkRateLimit,
  getClientThrottleKeyFromHeaders,
  rateLimits,
} from '@/lib/security/rate-limit';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ code: string }>;
}

type CertificateCredential = Extract<PublicCertificateVerification, { kind: 'active' | 'revoked' }>['credential'];
type CertificateLookupResult =
  | { kind: 'found'; credential: CertificateCredential }
  | { kind: 'not_found' }
  | { kind: 'rate_limited' };

const getCertificate = cache(async (rawCode: string): Promise<CertificateLookupResult> => {
  const normalizedCode = normalizeCertificateLookupCode(rawCode);
  if (!normalizedCode) {
    return { kind: 'not_found' };
  }

  const throttleKey = getClientThrottleKeyFromHeaders(await headers());
  const rateLimit = checkRateLimit(`certificate:${throttleKey}`, rateLimits.api);
  if (!rateLimit.success) {
    return { kind: 'rate_limited' };
  }

  const result = await getPublicCertificateVerification(normalizedCode);
  return result.kind === 'not_found'
    ? { kind: 'not_found' }
    : { kind: 'found', credential: result.credential };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const lookup = await getCertificate(code);
  if (lookup.kind === 'rate_limited') {
    return { title: 'คำขอมากเกินไป', robots: { index: false, follow: false } };
  }
  if (lookup.kind === 'not_found') {
    return { title: 'ไม่พบใบรับรอง', robots: { index: false, follow: false } };
  }

  const cert = lookup.credential;
  const title = cert.revokedAt ? 'ใบรับรองถูกเพิกถอนแล้ว' : `ใบรับรอง - ${cert.recipientName}`;
  const description = cert.revokedAt ? 'ใบรับรองนี้ถูกเพิกถอนแล้ว ไม่สามารถใช้เป็นหลักฐานที่ยังใช้งานได้' : `ใบรับรองสำเร็จหลักสูตร "${cert.courseTitle}" โดย ${cert.recipientName} จาก MilerDev`;

  return {
    title,
    description,
    robots: { index: false, follow: false },
    alternates: {
      canonical: `/certificate/${cert.code}`,
    },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `/certificate/${cert.code}`,
      siteName: 'MilerDev',
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [DEFAULT_OG_IMAGE.url],
    },
  };
}

export default async function CertificatePage({ params }: Props) {
  const { code } = await params;
  const [lookup, initialSession] = await Promise.all([getCertificate(code), readNavbarSession()]);

  if (lookup.kind === 'rate_limited') {
    return (
      <>
        <div className="print:hidden"><Navbar initialSession={initialSession} /></div>
        <MainContent className="min-h-screen bg-muted py-10 sm:py-14">
          <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
            <Alert variant="destructive" data-verification-status="rate-limited">
              <CircleX aria-hidden="true" />
              <AlertTitle>ตรวจสอบใบรับรองถี่เกินไป</AlertTitle>
              <AlertDescription>กรุณารอสักครู่แล้วลองตรวจสอบใบรับรองใหม่อีกครั้ง</AlertDescription>
            </Alert>
          </div>
        </MainContent>
        <div className="print:hidden"><Footer /></div>
      </>
    );
  }

  const cert = lookup.kind === 'found' ? lookup.credential : null;
  if (!cert) notFound();
  const isRevoked = !!cert.revokedAt;
  const { code: certificateCode, ...certificateData } = cert;

  return (
    <>
      <div className="print:hidden"><Navbar initialSession={initialSession} /></div>
      <MainContent className="min-h-screen bg-muted py-10 [background-image:radial-gradient(ellipse_at_80%_0%,color-mix(in_srgb,var(--color-accent-soft)_55%,transparent),transparent_50%)] sm:py-14 print:min-h-0 print:bg-background print:bg-none print:py-0">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 print:max-w-none print:px-0">
          <header className="mb-10 grid gap-6 border-b border-border/80 pb-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end print:hidden">
            <div>
              <h1 className="text-h1 font-semibold">ตรวจสอบใบรับรอง</h1>
              <p className="mt-4 max-w-2xl leading-7 text-muted-foreground">เอกสารสาธารณะสำหรับยืนยันผู้เรียน หลักสูตร วันที่สำเร็จ และสถานะใบรับรองจาก MilerDev</p>
            </div>
            <Alert
              variant={isRevoked ? 'destructive' : 'success'}
              data-verification-status={isRevoked ? 'revoked' : 'valid'}
            >
              {isRevoked ? <CircleX aria-hidden="true" /> : <BadgeCheck aria-hidden="true" />}
              <AlertTitle>{isRevoked ? 'เพิกถอนแล้ว' : 'ตรวจสอบแล้ว ใช้งานได้'}</AlertTitle>
              <AlertDescription>{isRevoked ? 'ใบรับรองนี้ถูกเพิกถอนแล้ว' : 'ใบรับรองนี้ตรวจสอบได้'}</AlertDescription>
            </Alert>
          </header>
          <CertificateCard cert={{ ...certificateData, certificateCode }} />
        </div>
      </MainContent>
      <div className="print:hidden"><Footer /></div>
    </>
  );
}
