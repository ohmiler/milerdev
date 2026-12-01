import 'server-only';

import { count, eq, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { courses, lessons } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import type { CoursePathCourse } from '@/lib/courses/course-path';

// The catalog is small; this cap only guards against an unexpectedly large one.
const CATALOG_LIMIT = 48;

/**
 * Every published course with its lesson count and length, for the course page's learning path and the
 * covers of the bundle it offers. A failed read is logged and returns none, so the page still renders.
 */
export async function getCoursePageCatalog(): Promise<CoursePathCourse[]> {
  try {
    const lessonStats = db
      .select({
        courseId: lessons.courseId,
        lessonCount: count().as('course_page_lesson_count'),
        durationSeconds: sql<number>`COALESCE(SUM(${lessons.videoDuration}), 0)`.as('course_page_duration'),
      })
      .from(lessons)
      .groupBy(lessons.courseId)
      .as('course_page_lesson_stats');
    const rows = await db
      .select({
        slug: courses.slug,
        title: courses.title,
        thumbnailUrl: courses.thumbnailUrl,
        lessonCount: sql<number>`COALESCE(${lessonStats.lessonCount}, 0)`,
        durationSeconds: sql<number>`COALESCE(${lessonStats.durationSeconds}, 0)`,
      })
      .from(courses)
      .leftJoin(lessonStats, eq(courses.id, lessonStats.courseId))
      .where(eq(courses.status, 'published'))
      .limit(CATALOG_LIMIT);
    // MySQL returns SUM as a decimal string.
    return rows.map((row) => ({ ...row, lessonCount: Number(row.lessonCount), durationSeconds: Number(row.durationSeconds) }));
  } catch (error) {
    logError(error, { action: 'courses.page_catalog.load_failed' });
    return [];
  }
}
