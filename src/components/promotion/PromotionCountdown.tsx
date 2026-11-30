'use client';

import { useEffect, useState } from 'react';

import { describeTimeLeft } from '@/lib/courses/promotion-display';

/**
 * The time left in a promotion, counted on the visitor's clock. It renders nothing until mounted, so the
 * server and client never disagree about "now"; once the promotion ends it says so.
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
  const [now, setNow] = useState<number | null>(null);
  const end = Date.parse(endsAt);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    // Seconds only show on the last day of the full countdown.
    const everySecond = precision === 'full' && end - Date.now() < 24 * 60 * 60 * 1000;
    const timer = window.setInterval(tick, everySecond ? 1000 : 60 * 1000);
    return () => window.clearInterval(timer);
  }, [end, precision]);

  if (now === null) return null;
  const timeLeft = describeTimeLeft(end - now, precision);
  return <span className={className}>{timeLeft ?? 'หมดเวลาโปรแล้ว'}</span>;
}
