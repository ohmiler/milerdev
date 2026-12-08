'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export default function CourseAccessDeniedNotice() {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('access') !== 'denied') return;
    url.searchParams.delete('access');
    router.replace?.(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  };

  return (
    <div className="container pt-4">
      <Alert variant="warning">
        <AlertCircle aria-hidden="true" />
        <AlertTitle>ยังเข้าบทเรียนนี้ไม่ได้</AlertTitle>
        <AlertDescription>
          <p>
            บัญชีนี้ยังไม่มีสิทธิ์เรียนคอร์สนี้ หรือสิทธิ์เรียนถูกระงับอยู่{' '}
            <a className="font-medium underline underline-offset-4" href="#course-action">ดูราคาและวิธีเข้าเรียน</a>
            {' '}ได้จากหน้านี้
          </p>
          <p>
            หากเพิ่งชำระเงินหรือคิดว่าเกิดความผิดพลาด ให้{' '}
            <Link className="font-medium underline underline-offset-4" href="/dashboard/payments">ตรวจสอบประวัติการชำระเงิน</Link>
            {' '}หรือ{' '}
            <Link className="font-medium underline underline-offset-4" href="/contact">ติดต่อทีมงาน</Link>
          </p>
        </AlertDescription>
        <AlertAction>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 gap-1.5 text-current hover:bg-background/60 hover:text-current"
            aria-label="ปิดการแจ้งเตือน"
            onClick={handleDismiss}
          >
            <X className="size-4" aria-hidden="true" />
            <span>ปิด</span>
          </Button>
        </AlertAction>
      </Alert>
    </div>
  );
}
