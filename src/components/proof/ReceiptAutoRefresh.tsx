'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { PaymentPresentation } from '@/lib/commerce/payment-presentation';

export const RECEIPT_POLL_INTERVAL_MS = 5_000;
export const RECEIPT_MAX_POLL_ATTEMPTS = 12;

const POLLABLE_STATES: ReadonlySet<PaymentPresentation['payment']['state']> = new Set([
  'verifying',
  'completed-access-pending',
]);

export default function ReceiptAutoRefresh({
  state,
}: {
  state: PaymentPresentation['payment']['state'];
}) {
  const router = useRouter();
  const [attempts, setAttempts] = useState(0);
  const [isRefreshing, startTransition] = useTransition();
  const active = POLLABLE_STATES.has(state);
  const exhausted = attempts >= RECEIPT_MAX_POLL_ATTEMPTS;

  useEffect(() => {
    if (!active || exhausted) return;
    const timer = setTimeout(() => {
      setAttempts((count) => count + 1);
      router.refresh();
    }, RECEIPT_POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [active, exhausted, attempts, router]);

  if (!active) return null;

  const handleManualRefresh = () => {
    startTransition(() => {
      if (exhausted) setAttempts(0);
      router.refresh();
    });
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-info/30 bg-info-muted px-4 py-3 text-sm text-info print:hidden"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {!exhausted ? <Spinner className="size-4 shrink-0" aria-hidden="true" /> : null}
        <p className="min-w-0 text-pretty">
          {exhausted
            ? 'หยุดตรวจสอบอัตโนมัติชั่วคราว กดปุ่มเพื่อตรวจสอบสถานะล่าสุดอีกครั้ง'
            : 'ระบบกำลังอัปเดตสถานะให้อัตโนมัติทุก 5 วินาที'}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isRefreshing}
        onClick={handleManualRefresh}
        className="h-auto min-h-10 shrink-0 gap-1.5 bg-background text-foreground whitespace-normal"
      >
        <RefreshCw className={isRefreshing ? 'size-4 animate-spin motion-reduce:animate-none' : 'size-4'} aria-hidden="true" />
        <span>{exhausted ? 'ตรวจสอบสถานะอีกครั้ง' : 'ตรวจสอบสถานะตอนนี้'}</span>
      </Button>
    </div>
  );
}
