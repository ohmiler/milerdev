// What the sale page and its share image say about the running promotion (ADR 0023). Pure, so the page,
// the share image and the tests agree.
import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import type { SitePromotion } from '@/lib/courses/promotion-display';

const BANGKOK = 'Asia/Bangkok';

const thb = new Intl.NumberFormat('th-TH', {
  style: 'currency',
  currency: 'THB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** "โปรธันวาคม", from the month the promotion ends in Thai time. */
export function describeSaleName(endsAt: string | null): string {
  if (!endsAt) return 'โปรโมชัน';
  const month = new Date(endsAt).toLocaleDateString('th-TH', { month: 'long', timeZone: BANGKOK });
  return `โปร${month}`;
}

/** "31 ธันวาคม 2569 เวลา 23:59 น." in Thai time, for the questions and the closing line. */
export function formatSaleEnd(endsAt: string): string {
  const date = new Date(endsAt);
  const day = date.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: BANGKOK });
  const time = date.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: BANGKOK });
  return `${day} เวลา ${time} น.`;
}

/** The label with its discount picked out, so the page can colour "ลด 50%" in "ลด 50% ทุกคอร์ส". */
export function splitDiscountLabel(label: string): { lead: string; highlight: string; rest: string } {
  const match = label.match(/^(.*?)((?:ลด\s*)?\d+%)(.*)$/);
  if (!match) return { lead: '', highlight: '', rest: label };
  return { lead: match[1], highlight: match[2], rest: match[3] };
}

export type SaleBundleOffer = {
  title: string;
  href: string;
  courseCount: number;
  lessonCount: number;
  coversEveryCourse: boolean;
  priceFormatted: string;
  separateCurrentFormatted: string;
  separateRegularFormatted: string;
  /** Against buying the same courses separately today, promotions included. */
  savingsTodayFormatted: string | null;
  /** Against the courses' regular prices. */
  savingsRegularFormatted: string | null;
};

/** The bundle as the sale page offers it, with what it saves. */
export function describeSaleBundle(
  bundle: { title: string; decisionFacts: Pick<BundleDecisionFacts, 'price' | 'evidence' | 'actions'> },
  publishedCourseCount: number,
): SaleBundleOffer {
  const { price, evidence, actions } = bundle.decisionFacts;
  const savingsToday = price.separateCurrent - price.bundle;
  const savingsRegular = price.separateRegular - price.bundle;
  return {
    title: bundle.title,
    href: actions.discovery.href,
    courseCount: evidence.courseCount,
    lessonCount: evidence.totalLessons,
    coversEveryCourse: evidence.courseCount >= publishedCourseCount,
    priceFormatted: price.bundleFormatted,
    separateCurrentFormatted: price.separateCurrentFormatted,
    separateRegularFormatted: price.separateRegularFormatted,
    savingsTodayFormatted: savingsToday > 0 ? thb.format(savingsToday) : null,
    savingsRegularFormatted: savingsRegular > 0 ? thb.format(savingsRegular) : null,
  };
}

/** "หรือเรียนครบ 4 คอร์ส ฿2,990" — the bundle line under the headline. */
export function describeBundleLine(bundle: SaleBundleOffer): string {
  return `หรือเรียน${bundle.coversEveryCourse ? 'ครบ' : 'รวม'} ${bundle.courseCount} คอร์ส ${bundle.priceFormatted}`;
}

/** The page title and description that search results and shared links show. */
export function describeSaleSeo({
  promotion,
  bundle,
  courseTitles,
}: {
  promotion: SitePromotion;
  bundle: SaleBundleOffer | null;
  courseTitles: readonly string[];
}): { title: string; description: string } {
  const name = describeSaleName(promotion.endsAt);
  const until = promotion.endsAt
    ? ` ถึง ${new Date(promotion.endsAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: BANGKOK })}`
    : '';
  const titles = courseTitles.length > 1
    ? `${courseTitles.slice(0, -1).join(', ')} และ ${courseTitles.at(-1)}`
    : courseTitles[0] ?? '';
  const bundlePart = bundle
    ? ` หรือเรียน${bundle.coversEveryCourse ? 'ครบ' : 'รวม'} ${bundle.courseCount} คอร์ส ${bundle.lessonCount} บทเรียน ในราคา ${bundle.priceFormatted}`
    : '';
  return {
    title: `${name} ${promotion.label}${bundle ? ` + แพ็ก ${bundle.courseCount} คอร์ส ${bundle.priceFormatted}` : ''}`,
    description: `คอร์สเขียนเว็บภาษาไทย ${titles} ${promotion.label}${bundlePart}${until}`.replace(/\s+/g, ' ').trim(),
  };
}

/** Links that open each network's own share screen for this page. */
export function buildShareLinks(url: string, text: string): { facebook: string; line: string; x: string } {
  const encodedUrl = encodeURIComponent(url);
  return {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    line: `https://social-plugins.line.me/lineit/share?url=${encodedUrl}`,
    x: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodeURIComponent(text)}`,
  };
}

/** Days, hours, minutes and seconds left, or null once the time has passed. */
export function splitTimeLeft(msLeft: number): { days: number; hours: number; minutes: number; seconds: number } | null {
  if (!Number.isFinite(msLeft) || msLeft <= 0) return null;
  const totalSeconds = Math.floor(msLeft / 1000);
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}
