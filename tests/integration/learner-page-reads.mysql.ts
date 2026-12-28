import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';

const mocks = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: (href: string) => { throw new Error(`REDIRECT:${href}`); },
}));
vi.mock('@/app/courses/[slug]/learn/EmptyCourseWorkspace', () => ({ default: () => null }));

import { certificates, courses, enrollments, lessonProgress, lessons, users } from '@/lib/db/schema';
import { countDatabaseWaits } from './database-waits';

/**
 * The dashboard and the learning pages read everything they can in one go, because each wait for the
 * database is slow from Bangkok (ADR 0026). These tests hold the number of waits, and hold the
 * joined reads to the member's own, not withdrawn, enrollments.
 */

let db: typeof import('@/lib/db').db;
let dashboard: typeof import('@/lib/learning/dashboard');
let workspace: typeof import('@/lib/learning/workspace');
let learnPage: typeof import('@/app/courses/[slug]/learn/page').default;
const suffix = randomBytes(6).toString('hex');
let counter = 0;
const id = (kind: string) => `lp-${suffix}-${kind}-${counter++}`;
const created = { users: [] as string[], courses: [] as string[] };

async function member() {
  const userId = id('u');
  await db.insert(users).values({ id: userId, email: `${userId}@example.test`, name: 'ผู้เรียนทดสอบ' });
  created.users.push(userId);
  return userId;
}

async function course(status: 'published' | 'draft' | 'archived' = 'published', lessonCount = 2) {
  const courseId = id('c');
  const slug = `learner-pages-${courseId}`;
  await db.insert(courses).values({ id: courseId, title: `Course ${courseId}`, slug, price: '100', status });
  created.courses.push(courseId);
  const lessonIds = Array.from({ length: lessonCount }, () => id('l'));
  await db.insert(lessons).values(lessonIds.map((lessonId, index) => ({ id: lessonId, courseId, title: `Lesson ${index + 1}`, content: `<p>secret ${lessonId}</p>`, orderIndex: index + 1 })));
  return { courseId, slug, lessonIds };
}

const enroll = (userId: string, courseId: string, revokedAt: Date | null = null) =>
  db.insert(enrollments).values({ id: id('e'), userId, courseId, revokedAt });
const watch = (userId: string, lessonId: string, completed: boolean) =>
  db.insert(lessonProgress).values({ id: id('p'), userId, lessonId, completed, watchTimeSeconds: 30, lastWatchedAt: new Date() });
const open = (slug: string) => learnPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) });

beforeAll(async () => {
  const { assertIsolatedIntegrationDb } = await import('./db-guard');
  assertIsolatedIntegrationDb();
  ({ db } = await import('@/lib/db'));
  dashboard = await import('@/lib/learning/dashboard');
  workspace = await import('@/lib/learning/workspace');
  learnPage = (await import('@/app/courses/[slug]/learn/page')).default;
  await db.run(sql`SELECT 1`);
});

beforeEach(() => mocks.auth.mockReset());

afterAll(async () => {
  if (!db) return;
  // Only rows created here; courses cascade to lessons, users to enrollments, progress and certificates.
  if (created.courses.length) await db.delete(courses).where(inArray(courses.id, created.courses));
  if (created.users.length) await db.delete(users).where(inArray(users.id, created.users));
});

describe('the dashboard read', () => {
  it('waits once, and keeps to the member\'s own courses, lessons and progress', async () => {
    const userId = await member();
    const other = await member();
    const mine = await course();
    const withdrawn = await course();
    const notMine = await course();
    await enroll(userId, mine.courseId);
    await enroll(userId, withdrawn.courseId, new Date());
    await enroll(other, mine.courseId);
    await enroll(other, notMine.courseId);
    await watch(userId, mine.lessonIds[0], true);
    await watch(userId, withdrawn.lessonIds[0], true);
    await watch(other, mine.lessonIds[1], true);

    const { result, waits } = await countDatabaseWaits(() => dashboard.getDashboardLearning(userId));

    expect(waits).toBe(1);
    expect(result.summary.courseCount).toBe(1);
    expect(result.primary.course?.slug).toBe(mine.slug);
    expect(result.primary.progress).toMatchObject({ completedLessons: 1, totalLessons: 2 });
    expect(result.remaining).toEqual([]);
  });

  it('counts every certificate that still stands, also for a course that was withdrawn', async () => {
    const userId = await member();
    const finished = await course();
    const withdrawn = await course();
    const cancelled = await course();
    await enroll(userId, finished.courseId);
    await enroll(userId, withdrawn.courseId, new Date());
    await enroll(userId, cancelled.courseId);
    const certificate = (courseId: string, revokedAt: Date | null) => ({
      id: id('cert'), userId, courseId, certificateCode: id('CODE'), recipientName: 'ผู้เรียนทดสอบ',
      courseTitle: 'Course', completedAt: new Date(), revokedAt,
    });
    await db.insert(certificates).values([
      certificate(finished.courseId, null),
      certificate(withdrawn.courseId, null),
      certificate(cancelled.courseId, new Date()),
    ]);

    const { summary } = await dashboard.getDashboardLearning(userId);

    expect(summary).toMatchObject({ courseCount: 2, activeCertificateCount: 2, paymentCount: 0 });
  });

  it('shows a member without a course an empty dashboard after one wait', async () => {
    const userId = await member();
    const { result, waits } = await countDatabaseWaits(() => dashboard.getDashboardLearning(userId));
    expect(waits).toBe(1);
    expect(result.primary.course).toBeNull();
    expect(result.summary.courseCount).toBe(0);
  });
});

describe('opening a course to learn', () => {
  it('sends an enrolled member to the lesson to go on with after one wait', async () => {
    const userId = await member();
    const { courseId, slug, lessonIds } = await course();
    await enroll(userId, courseId);
    await watch(userId, lessonIds[0], true);
    mocks.auth.mockResolvedValue({ user: { id: userId } });

    const { result, waits } = await countDatabaseWaits(() => open(slug).catch((error: Error) => error.message));

    expect(result).toBe(`REDIRECT:/courses/${slug}/learn/${lessonIds[1]}`);
    expect(waits).toBe(1);
  });

  it('keeps an archived course open for its learners', async () => {
    const userId = await member();
    const { courseId, slug, lessonIds } = await course('archived');
    await enroll(userId, courseId);
    mocks.auth.mockResolvedValue({ user: { id: userId } });
    await expect(open(slug)).rejects.toThrow(`REDIRECT:/courses/${slug}/learn/${lessonIds[0]}`);
  });

  it('refuses a member who never enrolled, whose access was withdrawn, or when only someone else enrolled', async () => {
    const outsider = await member();
    const withdrawn = await member();
    const learner = await member();
    const { courseId, slug } = await course();
    await enroll(withdrawn, courseId, new Date());
    await enroll(learner, courseId);

    for (const userId of [outsider, withdrawn]) {
      mocks.auth.mockResolvedValue({ user: { id: userId } });
      await expect(open(slug)).rejects.toThrow(`REDIRECT:/courses/${slug}?access=denied`);
    }
  });

  it('hides a draft from members who are not enrolled, and a course that does not exist', async () => {
    const { slug } = await course('draft');
    mocks.auth.mockResolvedValue({ user: { id: await member() } });
    await expect(open(slug)).rejects.toThrow('NOT_FOUND');
    await expect(open(`missing-${suffix}`)).rejects.toThrow('NOT_FOUND');
  });
});

describe('opening a lesson', () => {
  it('waits twice: once to decide on access, then for the lesson', async () => {
    const userId = await member();
    const { courseId, slug, lessonIds } = await course();
    await enroll(userId, courseId);

    const { result, waits } = await countDatabaseWaits(() => workspace.getLearningWorkspaceProjection({ memberId: userId, courseSlug: slug, lessonId: lessonIds[0] }));

    expect(result).toMatchObject({ kind: 'ready', isEnrolled: true, currentLesson: { id: lessonIds[0] } });
    expect(waits).toBe(2);
  });

  it('never asks the database for the lesson when access is refused', async () => {
    const outsider = await member();
    const withdrawn = await member();
    const elsewhere = await member();
    const locked = await course();
    const owned = await course();
    await enroll(withdrawn, locked.courseId, new Date());
    await enroll(elsewhere, owned.courseId);

    for (const memberId of [null, outsider, withdrawn, elsewhere]) {
      const { result, waits, statements } = await countDatabaseWaits(() => workspace.getLearningWorkspaceProjection({ memberId, courseSlug: locked.slug, lessonId: locked.lessonIds[0] }));
      expect(result).toEqual({ kind: 'access_denied', courseSlug: locked.slug });
      expect(waits).toBe(1);
      expect(statements.join('\n')).not.toMatch(/"content"|"video_url"/);
    }

    // A lesson of the locked course asked for through the address of a course the member owns.
    await expect(workspace.getLearningWorkspaceProjection({ memberId: elsewhere, courseSlug: owned.slug, lessonId: locked.lessonIds[0] }))
      .resolves.toEqual({ kind: 'not_found' });
  });
});
