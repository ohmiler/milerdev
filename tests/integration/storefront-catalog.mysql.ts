import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { courses } from '@/lib/db/schema';

let db: typeof import('@/lib/db').db;
let coursesRoute: typeof import('@/app/api/courses/route');
let catalogSql: typeof import('@/lib/courses/catalog-sql');

const suffix = randomBytes(6).toString('hex');
const tag = `catalog-sql-${suffix}`;
const createdCourseIds: string[] = [];

async function seedCourse(values: {
  key: string;
  price: string;
  promoPrice?: string | null;
  promoStartsAt?: Date | null;
  promoEndsAt?: Date | null;
  titleSuffix?: string;
}) {
  const id = `cs-${suffix}-${values.key}`;
  await db.insert(courses).values({
    id,
    title: `${tag} ${values.titleSuffix ?? values.key}`,
    slug: `${tag}-${values.key}`,
    price: values.price,
    promoPrice: values.promoPrice ?? null,
    promoStartsAt: values.promoStartsAt ?? null,
    promoEndsAt: values.promoEndsAt ?? null,
    status: 'published',
  });
  createdCourseIds.push(id);
  return id;
}

beforeAll(async () => {
  const { assertIsolatedIntegrationDb } = await import('./db-guard');
  assertIsolatedIntegrationDb();
  ({ db } = await import('@/lib/db'));
  coursesRoute = await import('@/app/api/courses/route');
  catalogSql = await import('@/lib/courses/catalog-sql');
  await db.run(sql`SELECT 1`);

  const past = new Date(Date.now() - 86_400_000 * 7);
  const yesterday = new Date(Date.now() - 86_400_000);
  const tomorrow = new Date(Date.now() + 86_400_000);

  await seedCourse({ key: 'free-zero', price: '0' });
  await seedCourse({ key: 'free-decimal', price: '0.00' });
  await seedCourse({ key: 'promo-free', price: '990.00', promoPrice: '0.00', promoStartsAt: past, promoEndsAt: tomorrow });
  await seedCourse({ key: 'expired-free-promo', price: '1590.00', promoPrice: '0.00', promoStartsAt: past, promoEndsAt: yesterday });
  await seedCourse({ key: 'cheap-590', price: '590.00' });
  await seedCourse({ key: 'promo-890', price: '1290.00', promoPrice: '890.00', promoStartsAt: past, promoEndsAt: tomorrow });
  await seedCourse({ key: 'literal-percent', price: '299.00', titleSuffix: '100%_exact' });
});

afterAll(async () => {
  if (!db) return;
  if (createdCourseIds.length) {
    await db.delete(courses).where(inArray(courses.id, createdCourseIds));
  }
});

describe('Course catalog numeric price filtering & sorting on real SQLite/D1', () => {
  it('filters free courses accurately (including 0, 0.00, and active 0.00 promos)', async () => {
    const response = await coursesRoute.GET(
      new Request(`http://localhost/api/courses?search=${encodeURIComponent(tag)}&price=free&limit=50`),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { courses: Array<{ slug: string }>; pagination: { total: number } };

    const slugs = body.courses.map((course) => course.slug).sort();
    expect(slugs).toEqual([
      `${tag}-free-decimal`,
      `${tag}-free-zero`,
      `${tag}-promo-free`,
    ]);
    expect(body.pagination.total).toBe(3);
  });

  it('filters paid courses accurately and excludes free / active free-promo courses', async () => {
    const response = await coursesRoute.GET(
      new Request(`http://localhost/api/courses?search=${encodeURIComponent(tag)}&price=paid&limit=50`),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { courses: Array<{ slug: string }>; pagination: { total: number } };

    const slugs = body.courses.map((course) => course.slug).sort();
    expect(slugs).toEqual([
      `${tag}-cheap-590`,
      `${tag}-expired-free-promo`,
      `${tag}-literal-percent`,
      `${tag}-promo-890`,
    ]);
    expect(body.pagination.total).toBe(4);
  });

  it('sorts paid courses numerically instead of lexicographically (299 < 590 < 890 < 1590)', async () => {
    const lowRes = await coursesRoute.GET(
      new Request(`http://localhost/api/courses?search=${encodeURIComponent(tag)}&price=paid&sort=price-low&limit=50`),
    );
    expect(lowRes.status).toBe(200);
    const lowBody = (await lowRes.json()) as { courses: Array<{ slug: string }> };
    expect(lowBody.courses.map((course) => course.slug)).toEqual([
      `${tag}-literal-percent`,
      `${tag}-cheap-590`,
      `${tag}-promo-890`,
      `${tag}-expired-free-promo`,
    ]);

    const highRes = await coursesRoute.GET(
      new Request(`http://localhost/api/courses?search=${encodeURIComponent(tag)}&price=paid&sort=price-high&limit=50`),
    );
    expect(highRes.status).toBe(200);
    const highBody = (await highRes.json()) as { courses: Array<{ slug: string }> };
    expect(highBody.courses.map((course) => course.slug)).toEqual([
      `${tag}-expired-free-promo`,
      `${tag}-promo-890`,
      `${tag}-cheap-590`,
      `${tag}-literal-percent`,
    ]);
  });

  it('escapes SQL LIKE wildcards in search queries', async () => {
    const pattern = `%${catalogSql.escapeSqlLike(`${tag} 100%_exact`)}%`;
    const rows = await db
      .select({ slug: courses.slug })
      .from(courses)
      .where(and(eq(courses.status, 'published'), sql`${courses.title} LIKE ${pattern} ESCAPE '\\'`))
      .orderBy(asc(courses.slug));

    expect(rows.map((row) => row.slug)).toEqual([`${tag}-literal-percent`]);
  });
});
