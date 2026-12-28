'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { CircleAlert, RotateCcw } from 'lucide-react';
import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import PageUpdating from '@/components/status/PageUpdating';
import { useMissingFileRecovery } from '@/components/status/useMissingFileRecovery';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export default function ProfileError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error('Profile route error:', error);
  }, [error]);

  const { recovering, retry: handleRetry } = useMissingFileRecovery(error, retry);

  if (recovering) return <PageUpdating />;

  return (
    <LearnerAccountShell
      current="profile"
      title="ไม่สามารถแสดงหน้าบัญชีได้ในขณะนี้"
      description="เกิดข้อผิดพลาดระหว่างโหลดข้อมูลบัญชีสมาชิก ลองโหลดใหม่ หรือสลับไปหน้าอื่นจากเมนูบัญชี"
    >
      <Alert variant="destructive" role="alert">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>โหลดข้อมูลบัญชีไม่สำเร็จ</AlertTitle>
        <AlertDescription>
          <p>
            ระบบไม่สามารถเตรียมหน้าบัญชีได้ในขณะนี้ ข้อมูลของคุณยังคงปลอดภัย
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
