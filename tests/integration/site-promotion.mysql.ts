import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';
import { courses, lessons } from '@/lib/db/schema';

/**
 * The promotion bar's summary on real MySQL: only published courses with lessons count, and only while
 * their promotion runs. Discounts far above anything in the shared fixtures keep the assertions exact.
 */

let db: typeof import('@/lib/db').db;
let sitePromotion: typeof import('@/lib/courses/site-promotion');
const suffix = randomBytes(6).toString('hex');
let counter = 0;
const createdCourses: string[] = [];
const NOW = new Date('2026-12-01T10:00:00.000Z');
const END = new Date('2026-12-31T16:59:00.000Z');

async function course(values: {
  status: 'published' | 'draft';
  price: string;
  promoPrice: string;
  promoStartsAt?: Date | null;
  promoEndsAt?: Date | null;
  lessons?: number;
}) {
  const courseId = `sp-${suffix}-${counter++}`;
  await db.insert(courses).values({
    id: courseId,
    title: `Course ${courseId}`,
    slug: `site-promotion-${courseId}`,
    price: values.price,
    promoPrice: values.promoPrice,
    promoStartsAt: values.promoStartsAt ?? null,
    promoEndsAt: values.promoEndsAt ?? null,
    status: values.status,
  });
  createdCourses.push(courseId);
  const lessonTotal = values.lessons ?? 1;
  if (lessonTotal > 0) {
    await db.insert(lessons).values(Array.from({ length: lessonTotal }, (_, index) => ({
      id: `${courseId}-l${index}`, courseId, title: `Lesson ${index}`, orderIndex: index + 1,
    })));
  }
  return courseId;
}

beforeAll(async () => {
  // Deliberately refuse owner databases and non-loopback connections.
  const target = new URL(process.env.DATABASE_URL ?? 'invalid');
  if (target.protocol !== 'mysql:' || target.hostname !== '127.0.0.1' || target.pathname !== '/milerdev_e2e') {
    throw new Error('Site promotion integration tests require the dedicated loopback milerdev_e2e database');
  }
  ({ db } = await import('@/lib/db'));
  sitePromotion = await import('@/lib/courses/site-promotion');
  await db.execute(sql`SELECT 1`);
});

afterAll(async () => {
  if (!db) return;
  // Only rows created here are removed; courses cascade to their lessons.
  if (createdCourses.length) await db.delete(courses).where(inArray(courses.id, createdCourses));
  await db.$client.end();
});

describe('Site promotion on real MySQL', () => {
  it('summarizes running promotions of published courses and ignores the rest', async () => {
    await course({ status: 'published', price: '10000.00', promoPrice: '1000.00', promoEndsAt: END });
    // Each of these would show a bigger discount if it counted.
    await course({ status: 'draft', price: '10000.00', promoPrice: '100.00', promoEndsAt: END });
    await course({ status: 'published', price: '10000.00', promoPrice: '200.00', promoEndsAt: new Date('2026-11-30T00:00:00.000Z') });
    await course({ status: 'published', price: '10000.00', promoPrice: '300.00', promoStartsAt: new Date('2027-01-01T00:00:00.000Z') });
    await course({ status: 'published', price: '10000.00', promoPrice: '400.00', lessons: 0 });

    const summary = await sitePromotion.getSitePromotion(NOW);

    expect(summary?.maxDiscountPercent).toBe(90);
    expect(summary?.endsAt).toBe(END.toISOString());
  });
});
