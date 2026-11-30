// The course a visitor came from when Login or Register was opened from a course page, so those
// pages can show what the visitor was about to buy instead of a form with no context.
import { and, eq, sql } from 'drizzle-orm';

import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { courseSlugFromReturnPath } from '@/lib/courses/auth-return-path';
import { db } from '@/lib/db';
import { courses, lessons } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';

export interface AuthReturnCourse {
  title: string;
  slug: string;
  thumbnailUrl: string | null;
  // "ฟรี", a formatted price, or null while the course is not open for enrollment.
  priceLabel: string | null;
}

/**
 * The published course behind a return path. A path that is not a course page, an unknown or
 * unpublished course, and a database failure all give null: the auth page then shows its plain form.
 */
export async function getAuthReturnCourse(returnTo: string): Promise<AuthReturnCourse | null> {
  const slug = courseSlugFromReturnPath(returnTo);
  if (!slug) return null;

  try {
    const [course] = await db
      .select({
        id: courses.id,
        title: courses.title,
        slug: courses.slug,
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

    // A course with no lessons is still being prepared and has no price to show.
    const [lessonStats] = await db
      .select({ lessonCount: sql<number>`COUNT(*)` })
      .from(lessons)
      .where(eq(lessons.courseId, course.id));

    const { readiness, price } = deriveCourseDecisionFacts({
      slug: course.slug,
      regularPrice: course.price,
      promotion: course.promoPrice === null
        ? null
        : { price: course.promoPrice, startsAt: course.promoStartsAt, endsAt: course.promoEndsAt },
      lessonCount: Number(lessonStats?.lessonCount) || 0,
    }, { now: new Date() });

    return {
      title: course.title,
      slug: course.slug,
      thumbnailUrl: course.thumbnailUrl,
      priceLabel: readiness === 'preparing' ? null : price.effective === 0 ? 'ฟรี' : price.effectiveFormatted,
    };
  } catch (error) {
    logError(error, { action: 'auth.return_course.load_failed' });
    return null;
  }
}
