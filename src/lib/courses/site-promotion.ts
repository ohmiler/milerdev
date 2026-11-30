// The promotion running now across published courses, for the promotion bar and the Home hero.
import { eq, sql } from 'drizzle-orm';

import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { summarizeSitePromotion, type SitePromotion } from '@/lib/courses/promotion-display';
import { db } from '@/lib/db';
import { courses, lessons } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';

/** Reads every published course's price and promotion, with the rules the course pages use. */
export async function getSitePromotion(now: Date = new Date()): Promise<SitePromotion | null> {
  try {
    const lessonCounts = db
      .select({ courseId: lessons.courseId, lessonCount: sql<number>`COUNT(*)`.as('lesson_count') })
      .from(lessons)
      .groupBy(lessons.courseId)
      .as('promotion_lesson_counts');

    const rows = await db
      .select({
        slug: courses.slug,
        price: courses.price,
        promoPrice: courses.promoPrice,
        promoStartsAt: courses.promoStartsAt,
        promoEndsAt: courses.promoEndsAt,
        lessonCount: sql<number>`COALESCE(${lessonCounts.lessonCount}, 0)`.as('lesson_count'),
      })
      .from(courses)
      .leftJoin(lessonCounts, eq(courses.id, lessonCounts.courseId))
      .where(eq(courses.status, 'published'));

    return summarizeSitePromotion(rows.map((row) => deriveCourseDecisionFacts({
      slug: row.slug,
      regularPrice: row.price,
      promotion: row.promoPrice === null
        ? null
        : { price: row.promoPrice, startsAt: row.promoStartsAt, endsAt: row.promoEndsAt },
      lessonCount: Number(row.lessonCount) || 0,
    }, { now })));
  } catch (error) {
    logError(error, { action: 'promotion.site_summary_failed' });
    return null;
  }
}
