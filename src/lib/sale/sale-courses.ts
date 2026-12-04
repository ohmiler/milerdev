import 'server-only';

import { and, asc, avg, count, eq, sql } from 'drizzle-orm';

import { deriveCourseDecisionFacts, type CourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { displayTopicName } from '@/lib/courses/topic-name';
import { db } from '@/lib/db';
import { courses, courseTags, lessons, reviews, tags, users } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import { describePathStep, planHomeCourses } from '@/lib/home/course-plan';
import { getExcerpt } from '@/lib/security/sanitize';

export type SaleCourseTag = {
  id: string;
  name: string;
  slug: string;
};

export type SaleCourse = {
  id: string;
  slug: string;
  title: string;
  /** The admin's summary, else the start of the description. */
  description: string | null;
  thumbnailUrl: string | null;
  decisionFacts: CourseDecisionFacts;
  tags: SaleCourseTag[];
  outcomes: string[];
  freeLessonHref: string | null;
  /** "ขั้นที่ 2 · ต่อจาก HTML CSS Masterful" on the learning path, else "คอร์สเสริม". */
  step: string;
};

// The catalog is small; this cap only guards against an unexpectedly large one.
const CATALOG_LIMIT = 48;
// A card shows at most two of the course's own learning outcomes, matching Home and /courses.
const CARD_OUTCOMES = 2;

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

    const [rows, courseTagRows, freeLessonRows] = await Promise.all([
      db
        .select({
          id: courses.id,
          slug: courses.slug,
          title: courses.title,
          summary: courses.summary,
          description: courses.description,
          thumbnailUrl: courses.thumbnailUrl,
          learningOutcomes: courses.learningOutcomes,
          price: courses.price,
          promoPrice: courses.promoPrice,
          promoStartsAt: courses.promoStartsAt,
          promoEndsAt: courses.promoEndsAt,
          instructorName: users.name,
          lessonCount: sql<number>`COALESCE(${lessonStats.lessonCount}, 0)`,
          durationSeconds: sql<number>`COALESCE(${lessonStats.durationSeconds}, 0)`,
          freePreviewCount: sql<number>`COALESCE(${lessonStats.freePreviewCount}, 0)`,
          averageRating: reviewStats.averageRating,
          reviewCount: sql<number>`COALESCE(${reviewStats.reviewCount}, 0)`,
        })
        .from(courses)
        .leftJoin(users, eq(courses.instructorId, users.id))
        .leftJoin(lessonStats, eq(courses.id, lessonStats.courseId))
        .leftJoin(reviewStats, eq(courses.id, reviewStats.courseId))
        .where(eq(courses.status, 'published'))
        .limit(CATALOG_LIMIT),
      db
        .select({
          courseId: courseTags.courseId,
          id: tags.id,
          name: tags.name,
          slug: tags.slug,
        })
        .from(courseTags)
        .innerJoin(tags, eq(courseTags.tagId, tags.id))
        .innerJoin(courses, and(eq(courses.id, courseTags.courseId), eq(courses.status, 'published'))),
      db
        .select({ courseId: lessons.courseId, id: lessons.id })
        .from(lessons)
        .innerJoin(courses, and(eq(lessons.courseId, courses.id), eq(courses.status, 'published')))
        .where(eq(lessons.isFreePreview, true))
        .orderBy(asc(lessons.courseId), asc(lessons.orderIndex), asc(lessons.id)),
    ]);

    const tagsByCourse = new Map<string, SaleCourseTag[]>();
    for (const tag of courseTagRows) {
      const existing = tagsByCourse.get(tag.courseId) ?? [];
      existing.push({ id: tag.id, name: displayTopicName(tag.name), slug: tag.slug });
      tagsByCourse.set(tag.courseId, existing);
    }

    const firstFreeLessonByCourse = new Map<string, string>();
    for (const row of freeLessonRows) {
      if (!firstFreeLessonByCourse.has(row.courseId)) {
        firstFreeLessonByCourse.set(row.courseId, row.id);
      }
    }

    const published = rows.map((row) => {
      const outcomes = Array.isArray(row.learningOutcomes)
        ? row.learningOutcomes
            .filter((outcome): outcome is string => typeof outcome === 'string' && outcome.trim() !== '')
            .slice(0, CARD_OUTCOMES)
        : [];
      const freeLessonId = firstFreeLessonByCourse.get(row.id);

      return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.summary ?? (row.description ? getExcerpt(row.description, 160) : null),
        thumbnailUrl: row.thumbnailUrl,
        tags: tagsByCourse.get(row.id) ?? [],
        outcomes,
        freeLessonHref: freeLessonId ? `/courses/${row.slug}/learn/${freeLessonId}` : null,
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
          instructor: row.instructorName ? { name: row.instructorName } : null,
          verifiedReview: Number(row.reviewCount) > 0
            ? { average: Number(row.averageRating) || 0, count: Number(row.reviewCount) }
            : null,
        }, { now }),
      };
    });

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
