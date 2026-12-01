// A published bundle with its courses, lesson stats and verified reviews, and the decision facts its pages
// show: the bundle page and the sale page (ADR 0023). Read-only: buying goes through the bundle checkout.
import 'server-only';

import { and, asc, avg, count, eq, inArray, isNull, sql } from 'drizzle-orm';

import { requirePublishedBundleCourses } from '@/lib/commerce/bundle-commerce';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { db } from '@/lib/db';
import {
  bundleCourses,
  bundles,
  courses,
  enrollments,
  lessons,
  reviews,
  users,
} from '@/lib/db/schema';

export async function getPublishedBundleDetail(slug: string) {
  const [bundle] = await db
    .select()
    .from(bundles)
    .where(eq(bundles.slug, slug))
    .limit(1);

  if (!bundle || bundle.status !== 'published') return null;

  const lessonStatsSubquery = db
    .select({
      courseId: lessons.courseId,
      lessonCount: count().as('bundle_detail_lesson_count'),
      totalDurationSeconds: sql<number>`COALESCE(SUM(${lessons.videoDuration}), 0)`.as('bundle_detail_duration_seconds'),
      freePreviewCount: sql<number>`COALESCE(SUM(CASE WHEN ${lessons.isFreePreview} = 1 THEN 1 ELSE 0 END), 0)`.as('bundle_detail_preview_count'),
    })
    .from(lessons)
    .groupBy(lessons.courseId)
    .as('bundle_detail_lesson_stats');
  const reviewStatsSubquery = db
    .select({
      courseId: reviews.courseId,
      averageRating: avg(reviews.rating).as('bundle_detail_average_rating'),
      reviewCount: count().as('bundle_detail_review_count'),
    })
    .from(reviews)
    .where(and(eq(reviews.isHidden, false), eq(reviews.isVerified, true)))
    .groupBy(reviews.courseId)
    .as('bundle_detail_review_stats');

  const bCourses = await db
    .select({
      courseId: bundleCourses.courseId,
      orderIndex: bundleCourses.orderIndex,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      coursePrice: courses.price,
      coursePromoPrice: courses.promoPrice,
      coursePromoStartsAt: courses.promoStartsAt,
      coursePromoEndsAt: courses.promoEndsAt,
      courseThumbnail: courses.thumbnailUrl,
      courseDescription: courses.description,
      courseStatus: courses.status,
      courseInstructorName: users.name,
      courseLessonCount: sql<number>`COALESCE(${lessonStatsSubquery.lessonCount}, 0)`.as('bundle_detail_course_lesson_count'),
      courseDurationSeconds: sql<number>`COALESCE(${lessonStatsSubquery.totalDurationSeconds}, 0)`.as('bundle_detail_course_duration_seconds'),
      coursePreviewCount: sql<number>`COALESCE(${lessonStatsSubquery.freePreviewCount}, 0)`.as('bundle_detail_course_preview_count'),
      courseAverageRating: reviewStatsSubquery.averageRating,
      courseReviewCount: sql<number>`COALESCE(${reviewStatsSubquery.reviewCount}, 0)`.as('bundle_detail_course_review_count'),
    })
    .from(bundleCourses)
    .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
    .leftJoin(users, eq(courses.instructorId, users.id))
    .leftJoin(lessonStatsSubquery, eq(courses.id, lessonStatsSubquery.courseId))
    .leftJoin(reviewStatsSubquery, eq(courses.id, reviewStatsSubquery.courseId))
    .where(eq(bundleCourses.bundleId, bundle.id))
    .orderBy(asc(bundleCourses.orderIndex));

  try {
    requirePublishedBundleCourses(bCourses.map((course) => ({
      id: course.courseId,
      status: course.courseStatus,
    })));
  } catch {
    return null;
  }

  return {
    ...bundle,
    courses: bCourses,
  };
}

export type PublishedBundleDetail = NonNullable<Awaited<ReturnType<typeof getPublishedBundleDetail>>>;

export function deriveBundleDetailFacts(
  bundle: PublishedBundleDetail,
  options: { now: Date; ownedCourseIds?: ReadonlySet<string> },
) {
  return deriveBundleDecisionFacts({
    slug: bundle.slug,
    price: bundle.price,
    courses: bundle.courses.map((course) => ({
      id: course.courseId,
      title: course.courseTitle,
      slug: course.courseSlug,
      orderIndex: course.orderIndex,
      regularPrice: course.coursePrice,
      promotion: course.coursePromoPrice === null
        ? null
        : {
            price: course.coursePromoPrice,
            startsAt: course.coursePromoStartsAt,
            endsAt: course.coursePromoEndsAt,
          },
      lessonCount: Number(course.courseLessonCount) || 0,
      knownDurationSeconds: Number(course.courseDurationSeconds) || 0,
      freePreviewCount: Number(course.coursePreviewCount) || 0,
      instructor: course.courseInstructorName
        ? { name: course.courseInstructorName }
        : null,
      verifiedReview: Number(course.courseReviewCount) > 0
        ? {
            average: course.courseAverageRating ?? 0,
            count: Number(course.courseReviewCount),
          }
        : null,
      owned: options.ownedCourseIds?.has(course.courseId) ?? false,
    })),
  }, { now: options.now });
}

/** The bundle's courses this member already has, so the price and actions account for them. */
export async function readOwnedBundleCourseIds(userId: string, courseIds: readonly string[]): Promise<Set<string>> {
  if (courseIds.length === 0) return new Set();
  const enrollmentRows = await db
    .select({ courseId: enrollments.courseId })
    .from(enrollments)
    .where(and(
      eq(enrollments.userId, userId),
      inArray(enrollments.courseId, [...courseIds]),
      isNull(enrollments.revokedAt),
    ));
  return new Set(enrollmentRows.map((enrollment) => enrollment.courseId));
}
