'use client';

import { useEffect, useState } from 'react';

import { splitTimeLeft } from '@/lib/sale/sale-offer';

const UNITS = [
  { key: 'days', label: 'วัน' },
  { key: 'hours', label: 'ชั่วโมง' },
  { key: 'minutes', label: 'นาที' },
  { key: 'seconds', label: 'วินาที' },
] as const;

/**
 * The time left in the sale on the visitor's clock (ADR 0023). It shows dashes until mounted, so the server
 * and the browser never disagree about "now"; once the end passes it says so.
 */
export default function SaleCountdown({ endsAt, tone = 'default' }: { endsAt: string; tone?: 'default' | 'inverse' }) {
  const [now, setNow] = useState<number | null>(null);
  const end = Date.parse(endsAt);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const left = now === null ? null : splitTimeLeft(end - now);
  if (now !== null && left === null) {
    return <p className="font-heading text-lg font-semibold">โปรนี้จบแล้ว</p>;
  }

  return (
    <div className="flex flex-wrap items-center gap-3.5">
      <span className={tone === 'inverse' ? 'font-heading font-semibold text-background/80' : 'font-heading font-semibold text-muted-foreground'}>โปรจบใน</span>
      {/* Read once as a sentence; the ticking digits are not announced. */}
      <p className="sr-only">
        {left ? `เหลือเวลา ${left.days} วัน ${left.hours} ชั่วโมง ${left.minutes} นาที` : 'กำลังนับเวลาที่เหลือ'}
      </p>
      <ul className="flex w-full gap-2 sm:w-auto" aria-hidden="true">
        {UNITS.map(({ key, label }) => (
          <li
            key={key}
            className={tone === 'inverse'
              ? 'flex min-w-0 flex-1 flex-col items-center rounded-2xl bg-background/10 px-3 pt-2 pb-1.5 leading-none sm:min-w-19 sm:flex-none'
              : 'flex min-w-0 flex-1 flex-col items-center rounded-2xl bg-navy px-3 pt-2 pb-1.5 leading-none text-background sm:min-w-19 sm:flex-none'}
          >
            <span className="font-heading text-2xl font-bold tabular-nums sm:text-3xl">
              {left ? String(left[key]).padStart(2, '0') : '--'}
            </span>
            <span className={tone === 'inverse' ? 'mt-1 text-caption text-background/70' : 'mt-1 text-caption text-background/75'}>{label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
