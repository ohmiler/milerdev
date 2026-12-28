'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import SkipToMainContent from '@/components/layout/SkipToMainContent';
import PageUpdating from '@/components/status/PageUpdating';
import StatusSurface from '@/components/status/StatusSurface';
import { useMissingFileRecovery } from '@/components/status/useMissingFileRecovery';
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
    console.error('Application error:', error);
  }, [error]);

  const { recovering, retry: handleRetry } = useMissingFileRecovery(error, () => {
    if (retry) {
      retry();
      return;
    }
    reset?.();
  });

  if (recovering) return <PageUpdating />;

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
