'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Info, X } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export default function PaymentCancellationNotice({ actionHref }: { actionHref?: string } = {}) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('payment') !== 'cancelled') return;
    url.searchParams.delete('payment');
    router.replace?.(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  };

  return (
    <div className="container pt-4">
      <Alert variant="info">
        <Info aria-hidden="true" />
        <AlertTitle>กลับจากหน้าชำระเงิน</AlertTitle>
        <AlertDescription>
          <p>
            คุณกลับมายังสินค้าที่เลือกหลังยกเลิกหน้าชำระเงิน สามารถทบทวนรายการและเลือกวิธีชำระเงินใหม่ได้
            {actionHref ? (
              <>
                {' '}
                <a className="font-medium underline underline-offset-4" href={actionHref}>ไปยังส่วนชำระเงิน</a>
              </>
            ) : null}
          </p>
          <p>
            การกลับมาหน้านี้ยังไม่ยืนยันผลการชำระเงิน หากมีการหักเงินแล้ว อย่าชำระซ้ำ{' '}
            <Link className="font-medium underline underline-offset-4" href="/dashboard/payments">ตรวจสอบประวัติการชำระเงิน</Link>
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
