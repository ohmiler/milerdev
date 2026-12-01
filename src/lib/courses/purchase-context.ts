import 'server-only';

import { and, eq } from 'drizzle-orm';

import { deriveBundleDetailFacts, getPublishedBundleDetail } from '@/lib/bundles/bundle-detail';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { db } from '@/lib/db';
import { courses } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import { describeSaleName } from '@/lib/sale/sale-offer';

/**
 * What a guest was buying when the buy button sent them to sign in or sign up: the course or bundle in the
 * sign-in return path, at today's price. The sign-in and sign-up pages show it so the buyer sees what the
 * account is for. Prices come from the same decision facts the product pages use.
 */
export type PurchaseContext = {
  kind: 'course' | 'bundle';
  title: string;
  /** "ชุดคอร์ส 4 คอร์ส" for a bundle; null for a course. */
  detail: string | null;
  coverUrls: string[];
  priceFormatted: string;
  /** The higher price it is compared with, when there is one: the course's regular price or the bundle's courses bought separately. */
  compareFormatted: string | null;
  /** "โปรธันวาคม" while a promotion lowers the price. */
  promotionName: string | null;
};

type PurchaseTarget = { kind: 'course' | 'bundle'; slug: string };

/** The product a sign-in return path points at, or null for any other page. */
export function readPurchaseTarget(returnTo: string): PurchaseTarget | null {
  const match = /^\/(courses|bundles)\/([^/?#]+)$/.exec(returnTo);
  if (!match) return null;
  let slug: string;
  try { slug = decodeURIComponent(match[2]); } catch { return null; }
  if (!/^[\p{L}\p{N}_-]{1,120}$/u.test(slug)) return null;
  return { kind: match[1] === 'courses' ? 'course' : 'bundle', slug };
}

async function readCourse(slug: string, now: Date): Promise<PurchaseContext | null> {
  const [course] = await db
    .select({
      title: courses.title,
      thumbnailUrl: courses.thumbnailUrl,
      price: courses.price,
      promoPrice: courses.promoPrice,
      promoStartsAt: courses.promoStartsAt,
      promoEndsAt: courses.promoEndsAt,
    })
    .from(courses)
    .where(and(eq(courses.slug, slug), eq(courses.status, 'published')))
    .limit(1);
  if (!course) return null;
  const facts = deriveCourseDecisionFacts({
    slug,
    regularPrice: course.price,
    promotion: course.promoPrice === null ? null : { price: course.promoPrice, startsAt: course.promoStartsAt, endsAt: course.promoEndsAt },
    // Only the price is shown here; readiness does not change it.
    lessonCount: 0,
  }, { now });
  // A free course has nothing to pay for.
  if (facts.price.isFree) return null;
  const discounted = facts.price.discountPercent !== null;
  return {
    kind: 'course',
    title: course.title,
    detail: null,
    coverUrls: course.thumbnailUrl ? [course.thumbnailUrl] : [],
    priceFormatted: facts.price.effectiveFormatted,
    compareFormatted: discounted ? facts.price.regularFormatted : null,
    promotionName: discounted ? describeSaleName(facts.promotion.endsAt) : null,
  };
}

async function readBundle(slug: string, now: Date): Promise<PurchaseContext | null> {
  const bundle = await getPublishedBundleDetail(slug);
  if (!bundle) return null;
  const facts = deriveBundleDetailFacts(bundle, { now });
  if (facts.price.isFree) return null;
  const promotion = await getSitePromotion(now);
  return {
    kind: 'bundle',
    title: bundle.title,
    detail: `ชุดคอร์ส ${facts.evidence.courseCount} คอร์ส`,
    coverUrls: bundle.courses.flatMap((course) => (course.courseThumbnail ? [course.courseThumbnail] : [])).slice(0, 4),
    priceFormatted: facts.price.bundleFormatted,
    compareFormatted: facts.price.separateRegular > facts.price.bundle ? facts.price.separateRegularFormatted : null,
    promotionName: promotion ? describeSaleName(promotion.endsAt) : null,
  };
}

/** The purchase behind a sign-in return path, or null when there is none or it cannot be read. */
export async function getPurchaseContext(returnTo: string, now: Date = new Date()): Promise<PurchaseContext | null> {
  const target = readPurchaseTarget(returnTo);
  if (!target) return null;
  try {
    return target.kind === 'course' ? await readCourse(target.slug, now) : await readBundle(target.slug, now);
  } catch (error) {
    // The page works without it: the buyer still signs in and returns to the product.
    logError(error, { action: 'auth.purchase_context.load_failed' });
    return null;
  }
}
