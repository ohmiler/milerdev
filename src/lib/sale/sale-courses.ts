import 'server-only';

import { and, avg, count, eq, sql } from 'drizzle-orm';

import { deriveCourseDecisionFacts, type CourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { db } from '@/lib/db';
import { courses, lessons, reviews } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import { describePathStep, planHomeCourses } from '@/lib/home/course-plan';
import { getExcerpt } from '@/lib/security/sanitize';

export type SaleCourse = {
  id: string;
  slug: string;
  title: string;
  /** The admin's summary, else the start of the description. */
  description: string | null;
  thumbnailUrl: string | null;
  decisionFacts: CourseDecisionFacts;
  /** "ขั้นที่ 2 · ต่อจาก HTML CSS Masterful" on the learning path, else "คอร์สเสริม". */
  step: string;
};

// The catalog is small; this cap only guards against an unexpectedly large one.
const CATALOG_LIMIT = 48;

/**
 * Every published course with its price today, the learning path first (ADR 0023). A failed read is logged
 * and returns none, so the page still offers the bundle.
 */
export async function getSaleCourses(now: Date): Promise<SaleCourse[]> {
  try {
    const lessonStats = db
      .select({
        courseId: lessons.courseId,
        lessonCount: count().as('sale_lesson_count'),
        durationSeconds: sql<number>`COALESCE(SUM(${lessons.videoDuration}), 0)`.as('sale_duration'),
        freePreviewCount: sql<number>`COALESCE(SUM(CASE WHEN ${lessons.isFreePreview} = 1 THEN 1 ELSE 0 END), 0)`.as('sale_preview_count'),
      })
      .from(lessons)
      .groupBy(lessons.courseId)
      .as('sale_lesson_stats');
    const reviewStats = db
      .select({
        courseId: reviews.courseId,
        averageRating: avg(reviews.rating).as('sale_average_rating'),
        reviewCount: count().as('sale_review_count'),
      })
      .from(reviews)
      .where(and(eq(reviews.isHidden, false), eq(reviews.isVerified, true)))
      .groupBy(reviews.courseId)
      .as('sale_review_stats');

    const rows = await db
      .select({
        id: courses.id,
        slug: courses.slug,
        title: courses.title,
        summary: courses.summary,
        description: courses.description,
        thumbnailUrl: courses.thumbnailUrl,
        price: courses.price,
        promoPrice: courses.promoPrice,
        promoStartsAt: courses.promoStartsAt,
        promoEndsAt: courses.promoEndsAt,
        lessonCount: sql<number>`COALESCE(${lessonStats.lessonCount}, 0)`,
        durationSeconds: sql<number>`COALESCE(${lessonStats.durationSeconds}, 0)`,
        freePreviewCount: sql<number>`COALESCE(${lessonStats.freePreviewCount}, 0)`,
        averageRating: reviewStats.averageRating,
        reviewCount: sql<number>`COALESCE(${reviewStats.reviewCount}, 0)`,
      })
      .from(courses)
      .leftJoin(lessonStats, eq(courses.id, lessonStats.courseId))
      .leftJoin(reviewStats, eq(courses.id, reviewStats.courseId))
      .where(eq(courses.status, 'published'))
      .limit(CATALOG_LIMIT);

    const published = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.summary ?? (row.description ? getExcerpt(row.description, 160) : null),
      thumbnailUrl: row.thumbnailUrl,
      decisionFacts: deriveCourseDecisionFacts({
        slug: row.slug,
        regularPrice: row.price,
        promotion: row.promoPrice === null
          ? null
          : { price: row.promoPrice, startsAt: row.promoStartsAt, endsAt: row.promoEndsAt },
        // MySQL returns these aggregates as strings.
        lessonCount: Number(row.lessonCount) || 0,
        knownDurationSeconds: Number(row.durationSeconds) || 0,
        freePreviewCount: Number(row.freePreviewCount) || 0,
        verifiedReview: Number(row.reviewCount) > 0
          ? { average: Number(row.averageRating) || 0, count: Number(row.reviewCount) }
          : null,
      }, { now }),
    }));

    const plan = planHomeCourses(published);
    if (plan.mode !== 'path') return published.map((course) => ({ ...course, step: 'คอร์สเสริม' }));
    const inPath = new Set(plan.steps.map((course) => course.slug));
    return [
      ...plan.steps.map((course, index) => ({
        ...course,
        step: describePathStep(index, index > 0 ? plan.steps[index - 1].title : null),
      })),
      ...published.filter((course) => !inPath.has(course.slug)).map((course) => ({ ...course, step: 'คอร์สเสริม' })),
    ];
  } catch (error) {
    logError(error, { action: 'sale.courses.load_failed' });
    return [];
  }
}
