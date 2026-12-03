// The free lessons Home offers, so a visitor meets the teaching in one click.
import { and, asc, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { courses, lessons } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';

type HomeCourse = { id: string; slug: string; title: string; freePreviewCount: number };

export type HomeFreeLesson = { id: string; title: string; durationSeconds: number | null; href: string };
export type HomeFreeLessonPreview = { courseTitle: string; courseSlug: string; lessons: HomeFreeLesson[] };
export type PublishedFreeLessonRow = {
  courseId: string;
  id: string;
  title: string;
  videoDuration: number | null;
};

/**
 * Loads all free preview lessons for published courses in curriculum order so Home can fetch
 * them in parallel with the course catalog without a sequential waterfall.
 */
export async function getPublishedHomeFreePreviewLessons(): Promise<PublishedFreeLessonRow[]> {
  try {
    return await db
      .select({
        courseId: lessons.courseId,
        id: lessons.id,
        title: lessons.title,
        videoDuration: lessons.videoDuration,
      })
      .from(lessons)
      .innerJoin(courses, eq(lessons.courseId, courses.id))
      .where(and(eq(courses.status, 'published'), eq(lessons.isFreePreview, true)))
      .orderBy(asc(lessons.courseId), asc(lessons.orderIndex), asc(lessons.id));
  } catch (error) {
    logError(error, { action: 'home.free_lesson.load_failed' });
    return [];
  }
}

/**
 * Picks the first `limit` free preview lessons of the first candidate course that has any.
 */
export function selectHomeFreeLessonPreview(
  candidates: readonly HomeCourse[],
  freeLessonRows: readonly PublishedFreeLessonRow[],
  limit = 5,
): HomeFreeLessonPreview | null {
  const course = candidates.find((candidate) => candidate.freePreviewCount > 0);
  if (!course) return null;

  const rows = freeLessonRows.filter((row) => row.courseId === course.id).slice(0, limit);
  if (rows.length === 0) return null;

  return {
    courseTitle: course.title,
    courseSlug: course.slug,
    lessons: rows.map((row) => ({
      id: row.id,
      title: row.title,
      durationSeconds: row.videoDuration && row.videoDuration > 0 ? row.videoDuration : null,
      href: `/courses/${course.slug}/learn/${row.id}`,
    })),
  };
}

/**
 * `courses` are published, in the order Home recommends them. Returns the first `limit` free preview
 * lessons, in curriculum order, of the first course that has any, or null when none does. Visitors may
 * open a free preview without an account.
 */
export async function getHomeFreeLessonPreview(
  courses: readonly HomeCourse[],
  limit = 5,
): Promise<HomeFreeLessonPreview | null> {
  const course = courses.find((candidate) => candidate.freePreviewCount > 0);
  if (!course) return null;

  try {
    const rows = await db
      .select({ id: lessons.id, title: lessons.title, videoDuration: lessons.videoDuration })
      .from(lessons)
      .where(and(eq(lessons.courseId, course.id), eq(lessons.isFreePreview, true)))
      // The same order as the course's curriculum.
      .orderBy(asc(lessons.orderIndex), asc(lessons.id))
      .limit(limit);
    if (rows.length === 0) return null;
    return {
      courseTitle: course.title,
      courseSlug: course.slug,
      lessons: rows.map((row) => ({
        id: row.id,
        title: row.title,
        durationSeconds: row.videoDuration && row.videoDuration > 0 ? row.videoDuration : null,
        href: `/courses/${course.slug}/learn/${row.id}`,
      })),
    };
  } catch (error) {
    logError(error, { action: 'home.free_lesson.load_failed' });
    return null;
  }
}

/** The first free preview lesson Home's "ทดลองบทเรียนฟรี" opens, or null when no course has one. */
export async function getHomeFreeLessonHref(courses: readonly HomeCourse[]): Promise<string | null> {
  const preview = await getHomeFreeLessonPreview(courses, 1);
  return preview?.lessons[0]?.href ?? null;
}
