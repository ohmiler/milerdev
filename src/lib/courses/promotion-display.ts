// How the site announces course promotions: one summary for the promotion bar and the Home hero, and the
// end date and time left wherever a promotion is shown. Pure, so client components can use it too.
import type { CourseDecisionFacts } from '@/lib/commerce/course-decision-facts';

export type SitePromotion = {
  /** "ลด 50% ทุกคอร์ส", "ลดทุกคอร์ส สูงสุด 60%" or "คอร์สลดราคา สูงสุด 50%". */
  label: string;
  maxDiscountPercent: number;
  /** When the first discounted course's promotion ends, or null when any of them has no end. */
  endsAt: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * Summarizes the promotions running now across the courses a visitor can buy (ready and not free).
 * Returns null when none of them is discounted. The end date is the earliest one, so the summary never
 * promises a price for longer than any course keeps it.
 */
export function summarizeSitePromotion(facts: readonly CourseDecisionFacts[]): SitePromotion | null {
  const forSale = facts.filter((course) => course.readiness === 'ready' && course.price.regular > 0);
  const discounted = forSale.filter((course) => course.price.discountPercent !== null);
  if (discounted.length === 0) return null;

  const percents = discounted.map((course) => course.price.discountPercent as number);
  const maxDiscountPercent = Math.max(...percents);
  const everyCourse = discounted.length === forSale.length;
  const samePercent = percents.every((percent) => percent === maxDiscountPercent);
  const label = everyCourse
    ? samePercent ? `ลด ${maxDiscountPercent}% ทุกคอร์ส` : `ลดทุกคอร์ส สูงสุด ${maxDiscountPercent}%`
    : `คอร์สลดราคา สูงสุด ${maxDiscountPercent}%`;

  const ends = discounted.map((course) => course.promotion.endsAt);
  const endsAt = ends.includes(null) ? null : earliestPromotionEnd(ends);

  return { label, maxDiscountPercent, endsAt };
}

/**
 * The first of these end dates, or null when none of the promotions has one. For a page that has to notice when
 * any price it shows ends; the summary above is null as soon as one promotion has no end.
 */
export function earliestPromotionEnd(ends: ReadonlyArray<string | null | undefined>): string | null {
  return ends.reduce<string | null>(
    (earliest, end) => (end && (earliest === null || Date.parse(end) < Date.parse(earliest)) ? end : earliest),
    null,
  );
}

/** "31 ธ.ค." in Thai time, the short form for bars and cards. */
export function formatPromotionEnd(endsAt: string): string {
  return new Date(endsAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
}

/**
 * The time left before `endsAt`, or null once it has passed. "days" gives one unit ("เหลือ 30 วัน",
 * then hours, then minutes); "full" gives days and hours, then hours, minutes and seconds on the last day.
 */
export function describeTimeLeft(msLeft: number, precision: 'days' | 'full'): string | null {
  if (!Number.isFinite(msLeft) || msLeft <= 0) return null;

  const days = Math.floor(msLeft / DAY_MS);
  const hours = Math.floor((msLeft % DAY_MS) / HOUR_MS);
  const minutes = Math.floor((msLeft % HOUR_MS) / MINUTE_MS);
  const seconds = Math.floor((msLeft % MINUTE_MS) / 1000);

  if (precision === 'days') {
    if (days >= 1) return `เหลือ ${days} วัน`;
    if (hours >= 1) return `เหลือ ${hours} ชั่วโมง`;
    return `เหลือ ${Math.max(minutes, 1)} นาที`;
  }

  if (days >= 1) return `เหลือ ${days} วัน ${hours} ชั่วโมง`;
  return `เหลือ ${hours} ชั่วโมง ${minutes} นาที ${seconds} วินาที`;
}
