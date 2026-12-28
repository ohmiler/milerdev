'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { AdminErrorState } from '@/components/admin/ui/AdminOperations';
import PageUpdating from '@/components/status/PageUpdating';
import { useMissingFileRecovery } from '@/components/status/useMissingFileRecovery';
import { Button } from '@/components/ui/button';

// Keeps a failing admin page inside the admin layout, so the sidebar stays usable.
export default function AdminError({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    console.error('Admin page error:', error);
  }, [error]);

  const { recovering, retry: handleRetry } = useMissingFileRecovery(error, () => {
    if (retry) {
      retry();
      return;
    }
    if (reset) {
      reset();
      return;
    }
    window.location.reload();
  });

  if (recovering) return <PageUpdating />;

  return (
    <AdminErrorState
      title="หน้านี้ทำงานต่อไม่ได้"
      description="เกิดข้อผิดพลาดระหว่างแสดงหน้านี้ ลองโหลดใหม่ หรือกลับไปที่ภาพรวม รายละเอียดทางเทคนิคถูกบันทึกไว้และไม่แสดงบนหน้านี้"
      action={(
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={handleRetry}>
            <RotateCcw data-icon="inline-start" aria-hidden />
            ลองใหม่อีกครั้ง
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin">กลับไปภาพรวม</Link>
          </Button>
        </div>
      )}
    />
  );
}
