'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CircleAlert, RotateCcw } from 'lucide-react';
import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import PageUpdating from '@/components/status/PageUpdating';
import { useMissingFileRecovery } from '@/components/status/useMissingFileRecovery';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { AccountNavigationKey } from '@/lib/navigation-model';

function resolveAccountSection(pathname: string | null): AccountNavigationKey {
  if (pathname?.startsWith('/dashboard/certificates')) return 'certificates';
  if (pathname?.startsWith('/dashboard/payments')) return 'payments';
  return 'dashboard';
}

// Keeps a failing member route inside the account shell so tabs and navigation stay usable.
export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const pathname = usePathname();
  const current = resolveAccountSection(pathname);

  useEffect(() => {
    console.error('Dashboard route error:', error);
  }, [error]);

  const { recovering, retry: handleRetry } = useMissingFileRecovery(error, retry);

  if (recovering) return <PageUpdating />;

  return (
    <LearnerAccountShell
      current={current}
      title="ไม่สามารถแสดงหน้านี้ได้ในขณะนี้"
      description="เกิดข้อผิดพลาดระหว่างโหลดข้อมูลบัญชีสมาชิก ลองโหลดใหม่ หรือสลับไปหน้าอื่นจากเมนูบัญชี"
    >
      <Alert variant="destructive" role="alert">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>โหลดข้อมูลไม่สำเร็จ</AlertTitle>
        <AlertDescription>
          <p>
            ระบบไม่สามารถเตรียมหน้านี้ได้ในขณะนี้ ข้อมูลการเรียนและประวัติในบัญชีของคุณยังคงปลอดภัย
            รายละเอียดทางเทคนิคถูกบันทึกไว้สำหรับการตรวจสอบและไม่แสดงบนหน้านี้
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button type="button" onClick={handleRetry}>
              <RotateCcw data-icon="inline-start" aria-hidden="true" />
              ลองใหม่อีกครั้ง
            </Button>
            <Button asChild variant="outline">
              <Link href="/dashboard">กลับหน้าการเรียนของฉัน</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/contact">ติดต่อทีมงาน</Link>
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    </LearnerAccountShell>
  );
}
