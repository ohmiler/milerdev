'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CircleAlert, RotateCcw } from 'lucide-react';
import MainContent from '@/components/layout/MainContent';
import SkipToMainContent from '@/components/layout/SkipToMainContent';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

// Keeps a failing lesson route inside the light learning workspace shell so learners can retry or return safely.
export default function LearnError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const params = useParams<{ slug?: string | string[] }>();
  const slug = typeof params?.slug === 'string' ? params.slug : '';
  const courseHref = slug ? `/courses/${slug}` : '/courses';

  useEffect(() => {
    Sentry.captureException(error);
    console.error('Learning workspace error:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-muted text-foreground" data-theme="light" data-surface="learning">
      <SkipToMainContent />
      <header
        className="sticky top-0 z-40 h-16 border-b border-border/80 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85"
        data-surface="learning"
        aria-label="แถบควบคุมการเรียน"
      >
        <div className="flex h-full items-center gap-3 px-4 sm:px-5">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            aria-label="MilerDev หน้าแรก"
          >
            <Image
              src="/milerdev-logo-transparent.png"
              alt=""
              width={32}
              height={32}
              className="size-8 object-contain"
            />
            <span className="font-heading text-sm font-semibold" translate="no">MilerDev</span>
          </Link>
          <div className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">พื้นที่การเรียน</p>
          <Button asChild size="sm" variant="ghost" className="min-h-11">
            <Link href={courseHref}>
              <ArrowLeft data-icon="inline-start" aria-hidden="true" />
              กลับหน้าคอร์ส
            </Link>
          </Button>
        </div>
      </header>

      <MainContent className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
        <Card className="border-border/80 shadow-[var(--academy-shadow-card)]">
          <CardContent className="flex flex-col gap-6 p-6 sm:p-8">
            <div>
              <h1 className="text-h2 font-semibold">ไม่สามารถโหลดบทเรียนได้ในขณะนี้</h1>
              <p className="mt-3 text-sm leading-7 text-muted-foreground sm:text-base">
                เกิดข้อผิดพลาดระหว่างเตรียมบทเรียนนี้ ความคืบหน้าที่บันทึกไว้แล้วจะไม่หายไป ลองโหลดใหม่อีกครั้ง หรือกลับไปที่หน้าคอร์ส
              </p>
            </div>

            <Alert variant="destructive" role="alert">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>ไม่สามารถแสดงเนื้อหาบทเรียนได้</AlertTitle>
              <AlertDescription>
                รายละเอียดทางเทคนิคถูกบันทึกไว้สำหรับการตรวจสอบและไม่แสดงบนหน้านี้
              </AlertDescription>
            </Alert>

            <div className="flex flex-wrap gap-3">
              <Button type="button" onClick={() => retry()}>
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
                ลองโหลดบทเรียนอีกครั้ง
              </Button>
              <Button asChild variant="outline">
                <Link href={courseHref}>กลับหน้าคอร์ส</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard">ไปหน้าการเรียนของฉัน</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </MainContent>
    </div>
  );
}
