import { revalidatePath, revalidateTag } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { courses } from '@/lib/db/schema';

type CourseSlug = string | null | undefined;

/** Data-cache tag for the default unfiltered `/courses` catalog snapshot. */
export const COURSE_CATALOG_CACHE_TAG = 'courses-catalog';

/** The sale page and every bundle page: they show courses, prices, tags and reviews too (ADR 0029). */
export function revalidateOfferPages(): void {
  revalidatePath('/sale');
  // 'layout', because the page sits in the (detail) route group: 'page' would need that folder in the path and
  // otherwise purges nothing.
  revalidatePath('/bundles/[slug]', 'layout');
}

/**
 * Purge the cached public pages that render course data. Pass every slug the
 * change touched (for example both the old and new slug after a rename).
 */
export function revalidateCoursePages(...slugs: CourseSlug[]): void {
  revalidatePath('/');
  revalidatePath('/courses');
  revalidateTag(COURSE_CATALOG_CACHE_TAG, { expire: 0 });
  for (const slug of new Set(slugs)) {
    if (slug) revalidatePath(`/courses/${slug}`);
  }
  revalidateOfferPages();
  revalidatePath('/sitemap.xml');
}

/** Same as revalidateCoursePages, for routes that only know the course id. */
export async function revalidateCoursePagesById(courseId: string): Promise<void> {
  const [course] = await db
    .select({ slug: courses.slug })
    .from(courses)
    .where(eq(courses.id, courseId))
    .limit(1);
  revalidateCoursePages(course?.slug);
}

/** For an instructor profile change: every course page that shows the instructor card. */
export async function revalidateInstructorCoursePages(instructorId: string): Promise<void> {
  const taught = await db
    .select({ slug: courses.slug })
    .from(courses)
    .where(eq(courses.instructorId, instructorId));
  revalidateCoursePages(...taught.map((course) => course.slug));
}
