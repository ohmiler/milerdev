'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Check, CircleAlert, Share2 } from 'lucide-react';
import Link from 'next/link';
import type { OwnerCertificateCollection } from '@/lib/certificates/credentials';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { showToast } from '@/components/ui/Toast';
import { formatThaiDate } from '@/lib/format';

function formatDate(date: string) {
  return formatThaiDate(date);
}

function describeCertificateSummary(summary: OwnerCertificateCollection['summary']): string | null {
  const parts = [
    summary.activeCount > 0 ? `${summary.activeCount} ใช้งานได้` : null,
    summary.revokedCount > 0 ? `${summary.revokedCount} เพิกถอน` : null,
    summary.missingCount > 0 ? `${summary.missingCount} รอใบรับรอง` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export default function CertificateCollection({
  initialData,
}: {
  initialData?: OwnerCertificateCollection;
} = {}) {
  const hasInitialData = initialData !== undefined;
  const [prevInitialData, setPrevInitialData] = useState(initialData);
  const [collection, setCollection] = useState<OwnerCertificateCollection | null>(initialData ?? null);
  const [repairing, setRepairing] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repairBusy = useRef(false);
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const [loading, setLoading] = useState(!hasInitialData);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  if (initialData !== prevInitialData) {
    setPrevInitialData(initialData);
    if (initialData !== undefined) {
      setCollection(initialData);
      setLoading(false);
      setError(false);
    }
  }

  const retry = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => () => {
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
  }, []);

  useEffect(() => {
    if (hasInitialData && reloadKey === 0) return;

    const controller = new AbortController();

    async function loadCertificates() {
      setLoading(true);
      setError(false);

      try {
        const response = await fetch('/api/certificates', { signal: controller.signal });
        if (!response.ok) throw new Error('Certificate request failed');
        const data = await response.json();
        if (!data.collection || !Array.isArray(data.collection.items)) throw new Error('Invalid collection');
        setCollection(data.collection);
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === 'AbortError') return;
        setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadCertificates();
    return () => controller.abort();
  }, [hasInitialData, reloadKey]);

  async function shareOrCopyCertificateLink(code: string, courseTitle: string) {
    const url = `${window.location.origin}/certificate/${code}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: `ใบรับรอง ${courseTitle} — MilerDev`,
            url,
          });
          showToast('แชร์ลิงก์ใบรับรองแล้ว', 'success');
          return;
        } catch (shareError) {
          if (shareError instanceof DOMException && shareError.name === 'AbortError') return;
          // Fall back to clipboard when Web Share is unavailable or fails.
        }
      }

      await navigator.clipboard.writeText(url);
      setCopiedCode(code);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopiedCode(null), 2000);
      showToast('คัดลอกลิงก์ใบรับรองแล้ว', 'success');
    } catch {
      showToast('ไม่สามารถคัดลอกลิงก์ได้', 'error', {
        description: 'กรุณาเปิดใบรับรองแล้วคัดลอกที่อยู่จากเบราว์เซอร์',
      });
    }
  }

  async function repair(courseSlug: string) {
    if (repairBusy.current) return;
    repairBusy.current = true;
    setRepairing(courseSlug);
    setRecoveryMessage('');
    try {
      const response = await fetch('/api/certificates/repair', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ courseSlug }),
      });
      const data = await response.json();
      const kind = data.result?.kind;
      if (response.ok && (kind === 'issued' || kind === 'ready')) {
        setRecoveryMessage('ตรวจสอบใบรับรองสำเร็จ'); retry();
      } else if (kind === 'revoked') {
        setRecoveryMessage('ใบรับรองถูกเพิกถอนแล้ว กรุณาติดต่อทีมงาน'); retry();
      } else if (kind === 'not_completed') {
        setRecoveryMessage('ยังไม่พบข้อมูลเรียนจบ กรุณากลับไปตรวจสอบการเรียน');
      } else {
        setRecoveryMessage(response.status === 429 ? 'ตรวจสอบถี่เกินไป กรุณารอสักครู่แล้วลองใหม่' : 'ยังออกใบรับรองไม่ได้ กรุณาลองใหม่หรือติดต่อทีมงาน');
      }
    } catch {
      setRecoveryMessage('ยังยืนยันผลไม่ได้ กรุณาโหลดข้อมูลอีกครั้งก่อนลองใหม่');
    } finally {
      repairBusy.current = false; setRepairing(null);
    }
  }

  if (loading) {
    return (
      <section className="flex flex-col gap-4" aria-live="polite" aria-busy="true">
        <span className="sr-only">กำลังโหลดใบรับรอง</span>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-32 rounded-full" />
            <Skeleton className="h-7 w-40" />
          </div>
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, index) => (
            <Card key={index} size="sm">
              <CardHeader className="gap-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-44" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-4 w-48" />
              </CardContent>
              <CardFooter className="gap-2">
                <Skeleton className="h-9 w-36 rounded-xl" />
                <Skeleton className="h-9 w-28 rounded-xl" />
              </CardFooter>
            </Card>
          ))}
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>ยังดึงใบรับรองไม่ได้</AlertTitle>
        <AlertDescription>
          <p>ตรวจสอบการเชื่อมต่อหรือสถานะการเข้าสู่ระบบ แล้วลองโหลดข้อมูลอีกครั้ง</p>
          <Button className="mt-4" type="button" variant="destructive" onClick={retry}>ลองใหม่</Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (!collection || collection.items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon"><Award aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>ยังไม่มีใบรับรอง</EmptyTitle>
          <EmptyDescription>เรียนบทเรียนให้ครบตามเงื่อนไขของคอร์ส แล้วใบรับรองที่ออกให้จะถูกรวมไว้ที่นี่</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button asChild><Link href={collection?.summary.hasEnrollment ? "/dashboard" : "/courses"}>{collection?.summary.hasEnrollment ? "กลับไปเรียนต่อ" : "เลือกคอร์สเรียน"}</Link></Button></EmptyContent>
      </Empty>
    );
  }

  const summaryText = describeCertificateSummary(collection.summary);

  return (
    <section className="flex flex-col gap-4" aria-labelledby="certificate-records-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Badge variant="outline">ใบรับรองที่ตรวจสอบได้</Badge>
          <h2 id="certificate-records-title" className="mt-1.5 font-heading text-xl font-semibold">ใบรับรองทั้งหมด</h2>
        </div>
        {summaryText ? (
          <p className="text-sm text-muted-foreground tabular-nums">{summaryText}</p>
        ) : null}
      </div>

      {recoveryMessage && <Alert variant="success" role="status"><AlertDescription>{recoveryMessage}</AlertDescription></Alert>}
      <div className="grid gap-4 md:grid-cols-2">
        {collection.items.map((certificate, index) => (
          <Card size="sm" className="border-border/80 transition-[border-color,box-shadow] duration-200 hover:border-link/40 hover:shadow-[var(--shadow-sm)]" key={certificate.kind === 'missing' ? certificate.courseSlug : certificate.code}>
            <CardHeader>
              <CardTitle>{certificate.courseTitle}</CardTitle>
              <CardDescription className="tabular-nums">
                {String(index + 1).padStart(2, '0')} · เรียนจบ {formatDate(certificate.completedAt)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Badge
                variant={certificate.kind === 'revoked' ? 'destructive' : 'secondary'}
                className={certificate.kind === 'active' ? 'border-transparent bg-success-muted text-success' : undefined}
              >
                {certificate.kind === 'active' ? 'ใช้งานได้' : certificate.kind === 'revoked' ? 'เพิกถอนแล้ว' : 'เรียนจบแล้ว ยังไม่มีใบรับรอง'}
              </Badge>
              {certificate.kind !== 'missing' && (
                <div className="mt-2.5 flex flex-col gap-1">
                  <p className="text-sm text-muted-foreground">
                    ชื่อบนใบรับรอง: <span className="font-medium text-foreground">{certificate.recipientName}</span>
                  </p>
                  <p className="break-all font-mono text-caption text-muted-foreground">{certificate.code}</p>
                </div>
              )}
            </CardContent>
            <CardFooter className="flex-wrap gap-2">
              {certificate.kind === 'missing' ? (
                <Button type="button" disabled={repairing !== null} aria-busy={repairing === certificate.courseSlug} onClick={() => void repair(certificate.courseSlug)}>
                  {repairing === certificate.courseSlug ? <Spinner data-icon="inline-start" aria-hidden="true" /> : null}
                  {repairing === certificate.courseSlug ? 'กำลังตรวจสอบ...' : 'ตรวจสอบและออกใบรับรอง'}
                </Button>
              ) : (
                <>
                  <Button asChild variant={certificate.kind === 'revoked' ? 'outline' : 'secondary'}>
                    <Link href={`/certificate/${certificate.code}`}>ตรวจสอบใบรับรอง</Link>
                  </Button>
                  {certificate.kind === 'active' && (
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => void shareOrCopyCertificateLink(certificate.code, certificate.courseTitle)}
                      aria-label={copiedCode === certificate.code ? undefined : `แชร์หรือคัดลอกลิงก์ใบรับรอง ${certificate.courseTitle}`}
                    >
                      {copiedCode === certificate.code ? (
                        <><Check data-icon="inline-start" aria-hidden="true" />คัดลอกแล้ว</>
                      ) : (
                        <><Share2 data-icon="inline-start" aria-hidden="true" />แชร์หรือคัดลอกลิงก์</>
                      )}
                    </Button>
                  )}
                </>
              )}
              {certificate.kind === 'revoked' || certificate.kind === 'missing' ? <Button asChild variant="outline"><Link href="/contact">ติดต่อทีมงาน</Link></Button> : null}
            </CardFooter>
          </Card>
        ))}
      </div>
    </section>
  );
}
