import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';
import { courses, lessons } from '@/lib/db/schema';

/** The lesson Home's free-lesson button opens, read from real MySQL. */

let db: typeof import('@/lib/db').db;
let freeLesson: typeof import('@/lib/home/free-lesson');
const suffix = randomBytes(6).toString('hex');
let counter = 0;
const createdCourses: string[] = [];
const id = (kind: string) => `hf-${suffix}-${kind}-${counter++}`;

async function course(lessonRows: Array<{ orderIndex: number; isFreePreview: boolean; videoDuration?: number }>) {
  const courseId = id('c');
  const slug = `home-free-${courseId}`;
  const title = `Course ${courseId}`;
  await db.insert(courses).values({ id: courseId, title, slug, price: '100', status: 'published' });
  createdCourses.push(courseId);
  const lessonIds = lessonRows.map(() => id('l'));
  if (lessonRows.length) {
    await db.insert(lessons).values(lessonRows.map((row, index) => ({
      id: lessonIds[index], courseId, title: `Lesson ${index}`, ...row,
    })));
  }
  return { id: courseId, slug, title, lessonIds, freePreviewCount: lessonRows.filter((row) => row.isFreePreview).length };
}

beforeAll(async () => {
  // Deliberately refuse owner databases and non-loopback connections.
  const target = new URL(process.env.DATABASE_URL ?? 'invalid');
  if (target.protocol !== 'mysql:' || target.hostname !== '127.0.0.1' || target.pathname !== '/milerdev_e2e') {
    throw new Error('Home free-lesson integration tests require the dedicated loopback milerdev_e2e database');
  }
  ({ db } = await import('@/lib/db'));
  freeLesson = await import('@/lib/home/free-lesson');
  await db.execute(sql`SELECT 1`);
});

afterAll(async () => {
  if (!db) return;
  // Only rows created here are removed; courses cascade to their lessons.
  if (createdCourses.length) await db.delete(courses).where(inArray(courses.id, createdCourses));
  await db.$client.end();
});

describe('Home free lesson on real MySQL', () => {
  it('opens the earliest free preview of the first course that has one, in curriculum order', async () => {
    const withoutPreview = await course([{ orderIndex: 1, isFreePreview: false }]);
    // Inserted out of order: the free preview at order 2 comes before the one at order 5.
    const starting = await course([
      { orderIndex: 1, isFreePreview: false },
      { orderIndex: 5, isFreePreview: true },
      { orderIndex: 2, isFreePreview: true },
    ]);
    const later = await course([{ orderIndex: 1, isFreePreview: true }]);

    const href = await freeLesson.getHomeFreeLessonHref([withoutPreview, starting, later]);

    expect(href).toBe(`/courses/${starting.slug}/learn/${starting.lessonIds[2]}`);
  });

  it('previews the starting course\'s free lessons in curriculum order, up to the limit, with their length', async () => {
    const starting = await course([
      { orderIndex: 3, isFreePreview: true, videoDuration: 271 },
      { orderIndex: 1, isFreePreview: true, videoDuration: 69 },
      { orderIndex: 2, isFreePreview: false },
      { orderIndex: 4, isFreePreview: true, videoDuration: 0 },
    ]);

    const preview = await freeLesson.getHomeFreeLessonPreview([starting], 2);

    expect(preview).toEqual({
      courseTitle: starting.title,
      courseSlug: starting.slug,
      lessons: [
        { id: starting.lessonIds[1], title: 'Lesson 1', durationSeconds: 69, href: `/courses/${starting.slug}/learn/${starting.lessonIds[1]}` },
        { id: starting.lessonIds[0], title: 'Lesson 0', durationSeconds: 271, href: `/courses/${starting.slug}/learn/${starting.lessonIds[0]}` },
      ],
    });
    // A lesson without a known length shows none.
    expect((await freeLesson.getHomeFreeLessonPreview([starting], 5))?.lessons.at(-1)?.durationSeconds).toBeNull();
  });

  it('offers no lesson when no course has a free preview', async () => {
    const locked = await course([{ orderIndex: 1, isFreePreview: false }]);

    expect(await freeLesson.getHomeFreeLessonHref([locked])).toBeNull();
    expect(await freeLesson.getHomeFreeLessonHref([])).toBeNull();
  });
});
