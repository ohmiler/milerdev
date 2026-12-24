import type { Ref } from 'react';
import { CircleAlert, RefreshCw } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

/**
 * Takes the place of a buy button while the buyer's session or access is unknown. Offering the price
 * then would ask a learner to pay again for a course they may already own.
 */
export default function AccessCheckFailed({
  onRetry,
  retryRef,
  size = 'default',
}: {
  onRetry: () => void;
  retryRef?: Ref<HTMLButtonElement>;
  size?: 'default' | 'lg';
}) {
  return (
    <div className="flex flex-col gap-3">
      <Alert variant="destructive">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>ยังตรวจสอบสิทธิ์เรียนไม่ได้</AlertTitle>
        <AlertDescription>กรุณาลองตรวจสอบใหม่อีกครั้งก่อนดำเนินการ เพื่อป้องกันการชำระซ้ำ</AlertDescription>
      </Alert>
      <Button ref={retryRef} type="button" variant="outline" size={size} className="w-full" onClick={onRetry}>
        <RefreshCw data-icon="inline-start" aria-hidden="true" />
        ตรวจสอบสิทธิ์อีกครั้ง
      </Button>
    </div>
  );
}
