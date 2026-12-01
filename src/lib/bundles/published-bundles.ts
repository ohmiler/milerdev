// Published bundles with their courses and pricing facts, for the catalog and Home.
import { asc, count, eq, sql } from 'drizzle-orm';

import {
  deriveBundleDecisionFacts,
  type BundleCourseDecisionSource,
  type BundleDecisionFacts,
} from '@/lib/commerce/bundle-decision-facts';
import { db } from '@/lib/db';
import { bundleCourses, bundles, courses, lessons } from '@/lib/db/schema';

export interface PublishedBundle {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  decisionFacts: BundleDecisionFacts;
}

/** Oldest first, each bundle's courses in bundle order. */
export async function getPublishedBundles(now: Date): Promise<PublishedBundle[]> {
  const lessonStatsSubquery = db
    .select({
      courseId: lessons.courseId,
      lessonCount: count().as('bundle_lesson_count'),
    })
    .from(lessons)
    .groupBy(lessons.courseId)
    .as('bundle_lesson_stats');
  const rows = await db
    .select({
      id: bundles.id,
      title: bundles.title,
      slug: bundles.slug,
      description: bundles.description,
      price: bundles.price,
      createdAt: bundles.createdAt,
      courseId: courses.id,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      coursePrice: courses.price,
      coursePromoPrice: courses.promoPrice,
      coursePromoStartsAt: courses.promoStartsAt,
      coursePromoEndsAt: courses.promoEndsAt,
      courseLessonCount: sql<number>`COALESCE(${lessonStatsSubquery.lessonCount}, 0)`.as('bundle_course_lesson_count'),
      orderIndex: bundleCourses.orderIndex,
    })
    .from(bundles)
    .leftJoin(bundleCourses, eq(bundles.id, bundleCourses.bundleId))
    .leftJoin(courses, eq(bundleCourses.courseId, courses.id))
    .leftJoin(lessonStatsSubquery, eq(courses.id, lessonStatsSubquery.courseId))
    .where(eq(bundles.status, 'published'))
    .orderBy(asc(bundles.createdAt), asc(bundleCourses.orderIndex));

  const bundleMap = new Map<string, {
    id: string;
    title: string;
    slug: string;
    description: string | null;
    price: string;
    courses: BundleCourseDecisionSource[];
  }>();

  for (const row of rows) {
    const existing = bundleMap.get(row.id) ?? {
      id: row.id,
      title: row.title,
      slug: row.slug,
      description: row.description,
      price: row.price,
      courses: [],
    };

    if (
      row.courseId
      && row.courseTitle
      && row.courseSlug
      && row.coursePrice !== null
    ) {
      existing.courses.push({
        id: row.courseId,
        title: row.courseTitle,
        slug: row.courseSlug,
        orderIndex: row.orderIndex,
        regularPrice: row.coursePrice,
        promotion: row.coursePromoPrice === null
          ? null
          : {
              price: row.coursePromoPrice,
              startsAt: row.coursePromoStartsAt,
              endsAt: row.coursePromoEndsAt,
            },
        lessonCount: Number(row.courseLessonCount) || 0,
      });
    }

    bundleMap.set(row.id, existing);
  }

  return Array.from(bundleMap.values()).map((bundle) => ({
    id: bundle.id,
    slug: bundle.slug,
    title: bundle.title,
    description: bundle.description,
    decisionFacts: deriveBundleDecisionFacts({
      slug: bundle.slug,
      price: bundle.price,
      courses: bundle.courses,
    }, { now }),
  }));
}
