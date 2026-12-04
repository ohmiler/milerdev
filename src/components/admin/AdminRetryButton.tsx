'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/components/ui/button';

export function AdminRetryButton({
  label = 'ลองอีกครั้ง',
  pendingLabel = 'กำลังโหลดใหม่',
}: {
  label?: string;
  pendingLabel?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="outline"
      disabled={isPending}
      onClick={() => {
        startTransition(() => {
          router.refresh();
        });
      }}
    >
      <RefreshCw data-icon="inline-start" className={isPending ? 'animate-spin' : undefined} aria-hidden />
      {isPending ? pendingLabel : label}
    </Button>
  );
}
