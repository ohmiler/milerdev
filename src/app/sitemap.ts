import { MetadataRoute } from 'next';
import { db } from '@/lib/db';
import { courses, bundles } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { absoluteUrl, SITE_URL } from '@/lib/content/seo';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { logError } from '@/lib/error-handler';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: 'daily', priority: 1 },
    { url: absoluteUrl('/courses'), changeFrequency: 'daily', priority: 0.9 },
    { url: absoluteUrl('/about'), changeFrequency: 'monthly', priority: 0.6 },
    { url: absoluteUrl('/hostinger'), changeFrequency: 'monthly', priority: 0.4 },
    { url: absoluteUrl('/contact'), changeFrequency: 'monthly', priority: 0.5 },
    { url: absoluteUrl('/faq'), changeFrequency: 'monthly', priority: 0.5 },
    { url: absoluteUrl('/terms'), changeFrequency: 'yearly', priority: 0.3 },
    { url: absoluteUrl('/privacy'), changeFrequency: 'yearly', priority: 0.3 },
  ];

  const [coursePages, bundlePages, sitePromotion] = await Promise.all([
    db
      .select({ slug: courses.slug, createdAt: courses.createdAt, updatedAt: courses.updatedAt })
      .from(courses)
      .where(eq(courses.status, 'published'))
      .then((publishedCourses) =>
        publishedCourses.map((course) => ({
          url: absoluteUrl(`/courses/${course.slug}`),
          lastModified: course.updatedAt || course.createdAt || undefined,
          changeFrequency: 'weekly' as const,
          priority: 0.8,
        })),
      )
      .catch((error) => {
        logError(error, { action: 'sitemap.courses_failed' });
        return [] as MetadataRoute.Sitemap;
      }),
    db
      .select({ slug: bundles.slug, createdAt: bundles.createdAt, updatedAt: bundles.updatedAt })
      .from(bundles)
      .where(eq(bundles.status, 'published'))
      .then((publishedBundles) =>
        publishedBundles.map((bundle) => ({
          url: absoluteUrl(`/bundles/${bundle.slug}`),
          lastModified: bundle.updatedAt || bundle.createdAt || undefined,
          changeFrequency: 'weekly' as const,
          priority: 0.7,
        })),
      )
      .catch((error) => {
        logError(error, { action: 'sitemap.bundles_failed' });
        return [] as MetadataRoute.Sitemap;
      }),
    // ADR 0023: the sale page is listed only while a promotion runs; it says the sale has ended otherwise.
    getSitePromotion(),
  ]);

  const salePages: MetadataRoute.Sitemap = sitePromotion
    ? [{ url: absoluteUrl('/sale'), changeFrequency: 'daily', priority: 0.9 }]
    : [];

  return [...staticPages, ...salePages, ...coursePages, ...bundlePages];
}
