import { randomBytes } from 'node:crypto';
import { isValidElement, type ReactNode } from 'react';
import { inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const dataCacheSeconds = vi.hoisted(() => new Map<string, number>());
// The catalog keeps its data, not its page, so its cache time is the one given here.
vi.mock('next/cache', () => ({
  unstable_cache: (read: unknown, keys: string[], options: { revalidate: number }) => {
    dataCacheSeconds.set(keys.join(), options.revalidate);
    return read;
  },
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock('next/font/google', () => ({ Montserrat: () => ({ className: '' }) }));

import PromotionEndRefresh from '@/components/promotion/PromotionEndRefresh';
import { courses, lessons } from '@/lib/db/schema';

/**
 * A cached page keeps the sale price it was made with. Once the sale ends it has to ask for a new page, and
 * the old one must not be kept for longer than PromotionEndRefresh keeps asking (ADR 0029).
 */
const REFRESH_COVERS_SECONDS = 15 * 60;
const HOUR = 60 * 60 * 1000;
const suffix = randomBytes(6).toString('hex');
const createdCourses: string[] = [];

let db: typeof import('@/lib/db').db;
let home: typeof import('@/app/page');
let catalog: typeof import('@/app/courses/page');
let coursePage: typeof import('@/app/courses/[slug]/page');

async function course(name: string, promo: { price: string; endsAt: Date | null } | null) {
  const id = `pe-${suffix}-${name}`;
  await db.insert(courses).values({
    id, title: `Course ${id}`, slug: id, price: '2000.00', status: 'published',
    promoPrice: promo?.price ?? null, promoEndsAt: promo?.endsAt ?? null,
  });
  createdCourses.push(id);
  await db.insert(lessons).values({ id: `${id}-l`, courseId: id, title: 'Lesson', orderIndex: 1 });
  return id;
}

/** Every end date the page watches, wherever it sits in the page. */
function watchedEnds(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(watchedEnds);
  if (!isValidElement<{ children?: ReactNode; endsAt?: string }>(node)) return [];
  if (node.type === PromotionEndRefresh) return [node.props.endsAt as string];
  return watchedEnds(node.props.children);
}

const openHome = async () => watchedEnds(await home.default());
const openCatalog = async (query = {}) => watchedEnds(await catalog.default({ searchParams: Promise.resolve(query) }));
const openCourse = async (slug: string) => watchedEnds(await coursePage.default({ params: Promise.resolve({ slug }) }));

beforeAll(async () => {
  const { assertIsolatedIntegrationDb } = await import('./db-guard');
  assertIsolatedIntegrationDb();
  ({ db } = await import('@/lib/db'));
  home = await import('@/app/page');
  catalog = await import('@/app/courses/page');
  coursePage = await import('@/app/courses/[slug]/page');
  await db.run(sql`SELECT 1`);
});

afterAll(async () => {
  // Only rows created here are removed; courses cascade to their lessons.
  if (createdCourses.length) await db.delete(courses).where(inArray(courses.id, createdCourses));
});

describe('cached pages that show a sale price', () => {
  it('are not kept for longer than they keep asking for a new page', () => {
    expect(home.revalidate).toBeLessThanOrEqual(REFRESH_COVERS_SECONDS);
    expect(coursePage.revalidate).toBeLessThanOrEqual(REFRESH_COVERS_SECONDS);
    expect(dataCacheSeconds.get('courses-default-catalog')).toBeLessThanOrEqual(REFRESH_COVERS_SECONDS);
  });

  it('watch nothing while no course is on sale', async () => {
    const regular = await course('regular', null);

    expect(await openHome()).toEqual([]);
    expect(await openCatalog()).toEqual([]);
    expect(await openCourse(regular)).toEqual([]);
  });

  it('watch the first sale to end, also while another course has a sale with no end', async () => {
    const soon = new Date(Math.ceil(Date.now() / 1000) * 1000 + HOUR);
    const later = new Date(soon.getTime() + HOUR);
    const endsSoon = await course('soon', { price: '1000.00', endsAt: soon });
    const endsLater = await course('later', { price: '900.00', endsAt: later });
    await course('open', { price: '800.00', endsAt: null });

    expect(await openHome()).toEqual([soon.toISOString()]);
    expect(await openCatalog()).toEqual([soon.toISOString()]);
    expect(await openCatalog({ price: 'paid' })).toEqual([soon.toISOString()]);
    expect(await openCourse(endsSoon)).toEqual([soon.toISOString()]);
    expect(await openCourse(endsLater)).toEqual([later.toISOString()]);
  });
});
