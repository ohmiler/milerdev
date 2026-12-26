import 'server-only';

import { PHASE_PRODUCTION_BUILD } from 'next/constants';

import { getPublishedBundles } from '@/lib/bundles/published-bundles';
import { readSitePromotion } from '@/lib/courses/site-promotion';
import { logError } from '@/lib/error-handler';
import { pickHomeBundle } from '@/lib/home/bundle-offer';
import { getSaleCourses } from '@/lib/sale/sale-courses';
import { describeSaleBundle } from '@/lib/sale/sale-offer';

async function readSaleParts(now: Date) {
  try {
    return await Promise.all([readSitePromotion(now), getSaleCourses(now), getPublishedBundles(now)]);
  } catch (error) {
    // `next build` prerenders the page where no database is attached, as it does Home.
    if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) return [null, [], []] as const;
    logError(error, { action: 'sale.load_failed' });
    throw error;
  }
}

/**
 * The running promotion, the courses on sale and the bundle on offer, for the sale page, its metadata and
 * its share image (ADR 0023). All three are cached, so a failed read throws instead of leaving a part out:
 * the last good page stays up, and "the sale has ended" is never saved because of a database error.
 */
export async function readSale(now: Date) {
  const [promotion, courses, bundles] = await readSaleParts(now);
  const bundle = pickHomeBundle(bundles);
  const offer = bundle ? describeSaleBundle(bundle, courses.length) : null;
  // The bundle's courses lead the share image, in bundle order; otherwise the courses on sale.
  const bundleSlugs = bundle?.decisionFacts.courses.map((course) => course.slug) ?? [];
  const bySlug = new Map(courses.map((course) => [course.slug, course]));
  const coverUrls = (bundleSlugs.length > 0 ? bundleSlugs.map((slug) => bySlug.get(slug)) : courses)
    .map((course) => course?.thumbnailUrl ?? null)
    .filter((url): url is string => Boolean(url));
  return { promotion, courses, bundle, offer, coverUrls };
}
