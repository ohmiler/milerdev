import 'server-only';

import { getPublishedBundles } from '@/lib/bundles/published-bundles';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { logError } from '@/lib/error-handler';
import { pickHomeBundle } from '@/lib/home/bundle-offer';
import { getSaleCourses } from '@/lib/sale/sale-courses';
import { describeSaleBundle } from '@/lib/sale/sale-offer';

/**
 * The running promotion, the courses on sale and the bundle on offer, for the sale page, its metadata and
 * its share image (ADR 0023). Each part that fails to load is left out rather than failing the page.
 */
export async function readSale(now: Date) {
  const [promotion, courses, bundles] = await Promise.all([
    getSitePromotion(now),
    getSaleCourses(now),
    // The bundle is one of two offers; the page still sells single courses without it.
    getPublishedBundles(now).catch((error) => {
      logError(error, { action: 'sale.bundles.load_failed' });
      return [];
    }),
  ]);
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
