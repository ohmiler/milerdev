// The lesson Home's "ทดลองบทเรียนฟรี" opens, so a visitor meets the teaching in one click.
import { and, asc, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { lessons } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';

type HomeCourse = { id: string; slug: string; freePreviewCount: number };

/**
 * `courses` are published, in the order Home recommends them. Returns the first free preview lesson of
 * the first course that has one, or null when none does. Visitors may open a free preview without an account.
 */
export async function getHomeFreeLessonHref(courses: readonly HomeCourse[]): Promise<string | null> {
  const course = courses.find((candidate) => candidate.freePreviewCount > 0);
  if (!course) return null;

  try {
    const [lesson] = await db
      .select({ id: lessons.id })
      .from(lessons)
      .where(and(eq(lessons.courseId, course.id), eq(lessons.isFreePreview, true)))
      // The same order as the course's curriculum.
      .orderBy(asc(lessons.orderIndex), asc(lessons.id))
      .limit(1);
    return lesson ? `/courses/${course.slug}/learn/${lesson.id}` : null;
  } catch (error) {
    logError(error, { action: 'home.free_lesson.load_failed' });
    return null;
  }
}
