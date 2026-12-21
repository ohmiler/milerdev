'use client';

import { describeTimeLeft } from '@/lib/courses/promotion-display';
import { useCountdownNow } from '@/lib/hooks/use-countdown-now';

/**
 * The time left in a promotion, counted on the visitor's clock. It renders nothing until mounted, so the
 * server and client never disagree about "now"; once the promotion ends it says so and stops ticking.
 */
export default function PromotionCountdown({
  endsAt,
  precision,
  className,
}: {
  endsAt: string;
  precision: 'days' | 'full';
  className?: string;
}) {
  const end = Date.parse(endsAt);
  const now = useCountdownNow(endsAt, { everySecondUnder24h: precision === 'full' });

  if (now === null) return null;
  const timeLeft = describeTimeLeft(end - now, precision);
  return <span className={className}>{timeLeft ?? 'หมดเวลาโปรแล้ว'}</span>;
}
