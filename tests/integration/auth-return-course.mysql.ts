import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';
import { courses, lessons } from '@/lib/db/schema';

/**
 * The course shown on Login and Register, on real MySQL: only a published course is named, and the
 * price is the one the course page charges.
 */

let db: typeof import('@/lib/db').db;
let getAuthReturnCourse: typeof import('@/lib/courses/auth-return-course').getAuthReturnCourse;
const suffix = randomBytes(6).toString('hex');
let counter = 0;
const created: string[] = [];

async function course(values: Partial<typeof courses.$inferInsert>, lessonCount = 1) {
  const courseId = `arc-${suffix}-${counter++}`;
  const slug = `auth-return-${courseId}`;
  await db.insert(courses).values({ id: courseId, title: `Course ${courseId}`, slug, price: '2500', status: 'published', ...values });
  created.push(courseId);
  for (let index = 0; index < lessonCount; index += 1) {
    await db.insert(lessons).values({ id: `${courseId}-l${index}`, courseId, title: 'Lesson', orderIndex: index });
  }
  return slug;
}

beforeAll(async () => {
  // Deliberately refuse owner databases and non-loopback connections.
  const target = new URL(process.env.DATABASE_URL ?? 'invalid');
  if (target.protocol !== 'mysql:' || target.hostname !== '127.0.0.1' || target.pathname !== '/milerdev_e2e') {
    throw new Error('Auth return course integration tests require the dedicated loopback milerdev_e2e database');
  }
  ({ db } = await import('@/lib/db'));
  ({ getAuthReturnCourse } = await import('@/lib/courses/auth-return-course'));
  await db.execute(sql`SELECT 1`);
});

afterAll(async () => {
  if (!db) return;
  // Only rows created here are removed; courses cascade to lessons.
  if (created.length) await db.delete(courses).where(inArray(courses.id, created));
  await db.$client.end();
});

describe('the course shown on Login and Register, on real MySQL', () => {
  it('names a published course with its regular price', async () => {
    const slug = await course({});

    expect(await getAuthReturnCourse(`/courses/${slug}`)).toMatchObject({ slug, priceLabel: '฿2,500' });
  });

  it('shows the promotion price while the promotion runs, and the regular price after it ends', async () => {
    const running = await course({ promoPrice: '1490', promoStartsAt: new Date(Date.now() - 60_000), promoEndsAt: new Date(Date.now() + 3_600_000) });
    const ended = await course({ promoPrice: '1490', promoStartsAt: new Date(Date.now() - 7_200_000), promoEndsAt: new Date(Date.now() - 3_600_000) });

    expect((await getAuthReturnCourse(`/courses/${running}`))?.priceLabel).toBe('฿1,490');
    expect((await getAuthReturnCourse(`/courses/${ended}`))?.priceLabel).toBe('฿2,500');
  });

  it('says a free course is free', async () => {
    const slug = await course({ price: '0' });

    expect((await getAuthReturnCourse(`/courses/${slug}`))?.priceLabel).toBe('ฟรี');
  });

  it('shows no price for a course with no lessons yet', async () => {
    const slug = await course({}, 0);

    expect(await getAuthReturnCourse(`/courses/${slug}`)).toMatchObject({ slug, priceLabel: null });
  });

  it('never names a draft course, an unknown course or another path', async () => {
    const draft = await course({ status: 'draft' });

    expect(await getAuthReturnCourse(`/courses/${draft}`)).toBeNull();
    expect(await getAuthReturnCourse(`/courses/missing-${suffix}`)).toBeNull();
    expect(await getAuthReturnCourse('/dashboard')).toBeNull();
    expect(await getAuthReturnCourse(`/courses/${draft}/learn`)).toBeNull();
  });
});
