'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import PromotionCountdown from '@/components/promotion/PromotionCountdown';
import { Badge } from '@/components/ui/badge';
import { formatPromotionEnd, type SitePromotion } from '@/lib/courses/promotion-display';
import { useCountdownNow } from '@/lib/hooks/use-countdown-now';

/** As wide as the countdown gets before the last day, when hours take over. Never shown. */
const COUNTDOWN_ROOM = 'เหลือ 00 วัน';

/**
 * The strip above the navigation while a promotion runs, leading to the sale page (ADR 0023). The page decides
 * whether one is running; the bar hides itself once the end passes on the visitor's clock, so a cached page
 * never keeps an ended offer up.
 */
export default function PromotionBar({ promotion }: { promotion: SitePromotion }) {
  const { endsAt } = promotion;
  const now = useCountdownNow(endsAt);
  const ended = Boolean(endsAt && now !== null && Date.parse(endsAt) <= now);

  if (ended) return null;

  return (
    <aside aria-label="โปรโมชั่น" className="bg-navy text-navy-foreground">
      <Link
        href="/sale"
        className="container flex flex-wrap items-center justify-center gap-x-2 gap-y-1 py-2.5 text-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:gap-x-3"
      >
        <Badge variant="discount" className="h-auto px-2 py-0.5 text-sm font-semibold sm:px-2.5">{promotion.label}</Badge>
        {endsAt ? <span>ถึง {formatPromotionEnd(endsAt)}</span> : null}
        {/* The countdown and the arrow wrap together, so a narrow phone never gets a line with only an arrow. */}
        <span className="inline-flex items-center gap-x-2 whitespace-nowrap sm:gap-x-3">
          {endsAt ? (
            // The countdown appears once the page is running. Its room is kept from the first paint, because
            // the bar growing to a second line would push the whole page down.
            <span className="inline-grid text-navy-muted-foreground *:col-start-1 *:row-start-1">
              <span className="invisible" aria-hidden="true">{COUNTDOWN_ROOM}</span>
              <PromotionCountdown endsAt={endsAt} precision="days" />
            </span>
          ) : null}
          {/* The whole bar is the link; on a phone the arrow alone keeps it on one line. */}
          <span className="inline-flex items-center gap-1 font-semibold text-link-inverse underline-offset-4 hover:underline">
            <span className="hidden sm:inline">ดูโปร</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </span>
        </span>
      </Link>
    </aside>
  );
}
