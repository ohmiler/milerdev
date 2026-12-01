'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';

import PromotionCountdown from '@/components/promotion/PromotionCountdown';
import { Badge } from '@/components/ui/badge';
import { formatPromotionEnd, type SitePromotion } from '@/lib/courses/promotion-display';

/**
 * The strip above the navigation while a promotion runs, leading to the sale page (ADR 0023). The page decides
 * whether one is running; the bar hides itself once the end passes on the visitor's clock, so a cached page
 * never keeps an ended offer up.
 */
export default function PromotionBar({ promotion }: { promotion: SitePromotion }) {
  const [ended, setEnded] = useState(false);
  const { endsAt } = promotion;

  useEffect(() => {
    if (!endsAt) return;
    const check = () => setEnded(Date.parse(endsAt) <= Date.now());
    check();
    const timer = window.setInterval(check, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  if (ended) return null;

  return (
    <aside aria-label="โปรโมชั่น" className="bg-navy text-background">
      <Link
        href="/sale"
        className="container flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 py-2.5 text-center text-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/40 sm:gap-x-3"
      >
        <Badge variant="discount" className="h-auto px-2.5 py-0.5 text-sm font-semibold">{promotion.label}</Badge>
        {endsAt ? <span>ถึง {formatPromotionEnd(endsAt)}</span> : null}
        {endsAt ? <PromotionCountdown endsAt={endsAt} precision="days" className="text-background/75" /> : null}
        {/* The whole bar is the link; on a phone the arrow alone keeps it on one line. */}
        <span className="inline-flex items-center gap-1 font-semibold text-link-inverse underline-offset-4 hover:underline">
          <span className="hidden sm:inline">ดูโปร</span>
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </span>
      </Link>
    </aside>
  );
}
