'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import SkipToMainContent from '@/components/layout/SkipToMainContent';
import StatusSurface from '@/components/status/StatusSurface';
import { Button } from '@/components/ui/button';

export default function Error({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
    console.error('Application error:', error);
  }, [error]);

  const handleRetry = () => {
    if (retry) {
      retry();
      return;
    }
    reset?.();
  };

  return (
    <>
      <SkipToMainContent />
      <StatusSurface
        standalone
        code="ERR"
        routeLabel="App / Recovery"
        title="เกิดข้อผิดพลาด"
        description="หน้านี้ทำงานต่อไม่ได้ในขณะนี้ ลองประมวลผลอีกครั้งเพื่อทำงานเดิมต่อ หรือกลับไปเริ่มจากหน้าแรก"
        note="รายละเอียดทางเทคนิคถูกเก็บไว้สำหรับการตรวจสอบและจะไม่แสดงบนหน้านี้"
      >
        <Button type="button" onClick={handleRetry}>
          <RotateCcw data-icon="inline-start" aria-hidden="true" />
          ลองใหม่อีกครั้ง
        </Button>
        <Button asChild variant="outline">
          <Link href="/">กลับหน้าแรก</Link>
        </Button>
      </StatusSurface>
    </>
  );
}
