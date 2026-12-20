import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
    certificates, courses, enrollments, lessonProgress, lessons, users,
} from '@/lib/db/schema';

/**
 * Characterization of certificate issuance and lesson progress on real MySQL.
 *
 * `certificates` has no unique (user, course) constraint: "one certificate per learner per
 * course" holds only because issuance locks the user row (SELECT ... FOR UPDATE). The
 * concurrency tests below are therefore the only thing guarding that rule.
 * Pins CURRENT behavior; KNOWN BEHAVIOR marks things worth a conscious decision later.
 */

const mocks = vi.hoisted(() => ({
    sendCertificateEmail: vi.fn().mockResolvedValue(true),
    auth: vi.fn(),
    logAudit: vi.fn(),
    revalidateCoursePagesById: vi.fn(),
}));
vi.mock('@/lib/notifications/email', () => ({ sendCertificateEmail: mocks.sendCertificateEmail }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/courses/revalidate', () => ({
    revalidateCoursePagesById: mocks.revalidateCoursePagesById,
}));

let db: typeof import('@/lib/db').db;
let issuance: typeof import('@/lib/certificates/issuance');
let credentials: typeof import('@/lib/certificates/credentials');
let progress: typeof import('@/lib/learning/progress');
let deleteLessonRoute: typeof import('@/app/api/admin/lessons/[lessonId]/route').DELETE;
let createLessonRoute: typeof import('@/app/api/admin/courses/[id]/lessons/route').POST;
const suffix = randomBytes(6).toString('hex');
let counter = 0;
const created = { users: [] as string[], courses: [] as string[] };
const id = (kind: string) => `lc-${suffix}-${kind}-${counter++}`;

async function seedLearner(opts: { lessons?: number; completed?: boolean; enrolled?: boolean; courseStatus?: 'draft' | 'published' } = {}) {
    const userId = id('u');
    const courseId = id('c');
    await db.insert(users).values({ id: userId, email: `${userId}@example.test`, name: 'Learner Name' });
    await db.insert(courses).values({ id: courseId, title: 'Course Title', slug: `course-${courseId}`, price: '0', status: opts.courseStatus ?? 'published' });
    created.users.push(userId); created.courses.push(courseId);
    const lessonIds: string[] = [];
    for (let i = 0; i < (opts.lessons ?? 1); i++) {
        const lessonId = id('l');
        await db.insert(lessons).values({ id: lessonId, courseId, title: `Lesson ${i}`, orderIndex: i });
        lessonIds.push(lessonId);
    }
    if (opts.enrolled !== false) {
        await db.insert(enrollments).values({
            userId, courseId, ...(opts.completed ? { completedAt: new Date(Date.now() - 60_000), progressPercent: 100 } : {}),
        });
    }
    return { userId, courseId, courseSlug: `course-${courseId}`, lessonIds };
}
const certsFor = (userId: string) => db.select().from(certificates).where(eq(certificates.userId, userId));
const enrollmentOf = async (userId: string, courseId: string) =>
    (await db.select().from(enrollments).where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))))[0];
const complete = (userId: string, lessonId: string, completed = true) =>
    progress.updateLearningProgress({ userId, lessonId, completed, watchTimeSeconds: 10 });

beforeAll(async () => {
    // Deliberately refuse owner databases and non-loopback connections.
    const { assertIsolatedIntegrationDb } = await import('./db-guard');
    assertIsolatedIntegrationDb();
    ({ db } = await import('@/lib/db'));
    issuance = await import('@/lib/certificates/issuance');
    credentials = await import('@/lib/certificates/credentials');
    progress = await import('@/lib/learning/progress');
    ({ DELETE: deleteLessonRoute } = await import('@/app/api/admin/lessons/[lessonId]/route'));
    ({ POST: createLessonRoute } = await import('@/app/api/admin/courses/[id]/lessons/route'));
    await db.run(sql`SELECT 1`);
});

afterAll(async () => {
    if (!db) return;
    // Only rows created here are removed; shared tables are never truncated.
    if (created.users.length) {
        await db.delete(certificates).where(inArray(certificates.userId, created.users));
        await db.delete(lessonProgress).where(inArray(lessonProgress.userId, created.users));
        await db.delete(enrollments).where(inArray(enrollments.userId, created.users));
    }
    if (created.courses.length) {
        await db.delete(lessons).where(inArray(lessons.courseId, created.courses));
        await db.delete(courses).where(inArray(courses.id, created.courses));
    }
    if (created.users.length) await db.delete(users).where(inArray(users.id, created.users));
});

describe('certificate issuance on real MySQL', () => {
    it('issues a certificate for a completed enrollment, copying learner, course and completion date', async () => {
        const a = await seedLearner({ completed: true });
        const enrollment = await enrollmentOf(a.userId, a.courseId);

        const result = await issuance.ensureCompletedCertificate(a.userId, a.courseId);

        expect(result.kind).toBe('issued');
        const [row] = await certsFor(a.userId);
        expect(row.certificateCode).toMatch(/^CERT-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
        expect(row.recipientName).toBe('Learner Name');
        expect(row.courseTitle).toBe('Course Title');
        expect(row.completedAt.getTime()).toBe(enrollment.completedAt!.getTime());
        expect(row.revokedAt).toBeNull();
    });

    it('refuses to issue on completion authority when the course is not completed', async () => {
        const a = await seedLearner({ completed: false });

        expect(await issuance.ensureCompletedCertificate(a.userId, a.courseId)).toEqual({ kind: 'not_completed' });
        expect(await certsFor(a.userId)).toHaveLength(0);
    });

    it('lets explicit admin intent issue without completion', async () => {
        const a = await seedLearner({ completed: false });

        const { certificate, isNew } = await issuance.issueCertificate(a.userId, a.courseId);

        expect(isNew).toBe(true);
        expect(certificate.userId).toBe(a.userId);
        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('serializes concurrent completion-authority issuance into exactly one certificate', async () => {
        const a = await seedLearner({ completed: true });

        const results = await Promise.all([1, 2, 3].map(() => issuance.ensureCompletedCertificate(a.userId, a.courseId)));

        expect(results.filter((r) => r.kind === 'issued')).toHaveLength(1);
        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('serializes an admin issue racing a completion issue into exactly one certificate', async () => {
        const a = await seedLearner({ completed: true });

        await Promise.all([
            issuance.issueCertificate(a.userId, a.courseId),
            issuance.ensureCompletedCertificate(a.userId, a.courseId),
        ]);

        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('returns the existing certificate instead of issuing a second one', async () => {
        const a = await seedLearner({ completed: true });
        const first = await issuance.ensureCompletedCertificate(a.userId, a.courseId);

        const second = await issuance.ensureCompletedCertificate(a.userId, a.courseId);

        expect(second).toMatchObject({ kind: 'ready', code: (first as { code: string }).code });
        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('does not reissue over a revoked certificate, for either authority (KNOWN BEHAVIOR)', async () => {
        const a = await seedLearner({ completed: true });
        await issuance.ensureCompletedCertificate(a.userId, a.courseId);
        await db.update(certificates).set({ revokedAt: new Date(), revokedReason: 'test' }).where(eq(certificates.userId, a.userId));

        expect((await issuance.ensureCompletedCertificate(a.userId, a.courseId)).kind).toBe('revoked');
        const admin = await issuance.issueCertificate(a.userId, a.courseId);
        expect(admin.isNew).toBe(false);
        expect(admin.certificate.revokedAt).not.toBeNull();
        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('sends the email only for a newly issued certificate', async () => {
        const a = await seedLearner({ completed: true });
        mocks.sendCertificateEmail.mockClear();

        await issuance.ensureCompletedCertificate(a.userId, a.courseId);
        await issuance.ensureCompletedCertificate(a.userId, a.courseId);

        expect(mocks.sendCertificateEmail).toHaveBeenCalledTimes(1);
    });
});

describe('lesson progress on real MySQL', () => {
    it('completing the last lesson completes the enrollment and issues the certificate', async () => {
        const a = await seedLearner({ lessons: 2 });
        await complete(a.userId, a.lessonIds[0]);

        const result = await complete(a.userId, a.lessonIds[1]);

        expect(result).toMatchObject({ status: 'saved', courseCompleted: true });
        const enrollment = await enrollmentOf(a.userId, a.courseId);
        expect(enrollment.progressPercent).toBe(100);
        expect(enrollment.completedAt).toBeInstanceOf(Date);
        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('completing one of two lessons reaches 50% and issues nothing', async () => {
        const a = await seedLearner({ lessons: 2 });

        const result = await complete(a.userId, a.lessonIds[0]);

        expect(result).toMatchObject({ status: 'saved', courseCompleted: false });
        const enrollment = await enrollmentOf(a.userId, a.courseId);
        expect(enrollment.progressPercent).toBe(50);
        expect(enrollment.completedAt).toBeNull();
        expect(await certsFor(a.userId)).toHaveLength(0);
    });

    it('completes the course and issues one certificate when the last two lessons finish at once', async () => {
        const a = await seedLearner({ lessons: 2 });

        await Promise.all(a.lessonIds.map((lessonId) => complete(a.userId, lessonId)));

        const rows = await db.select().from(lessonProgress).where(eq(lessonProgress.userId, a.userId));
        expect(rows.filter((r) => r.completed)).toHaveLength(2);
        const enrollment = await enrollmentOf(a.userId, a.courseId);
        expect(enrollment.progressPercent).toBe(100);
        expect(enrollment.completedAt).toBeInstanceOf(Date);
        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('refuses progress on a paid lesson without an enrollment and writes nothing', async () => {
        const a = await seedLearner({ enrolled: false });

        expect(await complete(a.userId, a.lessonIds[0])).toEqual({ status: 'forbidden' });
        expect(await db.select().from(lessonProgress).where(eq(lessonProgress.userId, a.userId))).toHaveLength(0);
    });

    it('saves progress on a free-preview lesson without creating an enrollment', async () => {
        const a = await seedLearner({ enrolled: false });
        await db.update(lessons).set({ isFreePreview: true }).where(eq(lessons.id, a.lessonIds[0]));

        const result = await complete(a.userId, a.lessonIds[0]);

        expect(result).toMatchObject({ status: 'saved', enrollmentId: null, courseCompleted: false });
        expect(await db.select().from(enrollments).where(eq(enrollments.userId, a.userId))).toHaveLength(0);
    });

    it('never lowers watch time', async () => {
        const a = await seedLearner();
        await progress.updateLearningProgress({ userId: a.userId, lessonId: a.lessonIds[0], watchTimeSeconds: 90 });

        await progress.updateLearningProgress({ userId: a.userId, lessonId: a.lessonIds[0], watchTimeSeconds: 30 });

        const [row] = await db.select().from(lessonProgress).where(eq(lessonProgress.userId, a.userId));
        expect(row.watchTimeSeconds).toBe(90);
    });

    it('un-completing a lesson clears course completion but keeps the issued certificate (KNOWN BEHAVIOR)', async () => {
        const a = await seedLearner();
        await complete(a.userId, a.lessonIds[0]);
        expect(await certsFor(a.userId)).toHaveLength(1);

        await complete(a.userId, a.lessonIds[0], false);

        const enrollment = await enrollmentOf(a.userId, a.courseId);
        expect(enrollment.completedAt).toBeNull();
        expect(enrollment.progressPercent).toBe(0);
        const certs = await certsFor(a.userId);
        expect(certs).toHaveLength(1);
        expect(certs[0].revokedAt).toBeNull();
    });
});

describe('lesson mutation recalculation and certificate repair on real MySQL', () => {
    it('recalculates progress to 100% and sets completedAt when deleting an unfinished lesson completes the course', async () => {
        const a = await seedLearner({ lessons: 2 });
        mocks.auth.mockResolvedValue({ user: { id: a.userId, role: 'admin' } });

        await complete(a.userId, a.lessonIds[0]);
        expect((await enrollmentOf(a.userId, a.courseId)).progressPercent).toBe(50);
        expect((await enrollmentOf(a.userId, a.courseId)).completedAt).toBeNull();

        const res = await deleteLessonRoute(
            new Request(`http://localhost/api/admin/lessons/${a.lessonIds[1]}`, { method: 'DELETE' }),
            { params: Promise.resolve({ lessonId: a.lessonIds[1] }) },
        );

        expect(res.status).toBe(200);
        const enrollment = await enrollmentOf(a.userId, a.courseId);
        expect(enrollment.progressPercent).toBe(100);
        expect(enrollment.completedAt).toBeInstanceOf(Date);

        const cert = await issuance.ensureCompletedCertificate(a.userId, a.courseId);
        expect(cert.kind).toBe('issued');
    });

    it('rejects deleting the last lesson of a published course with 409, while allowing it on a draft course', async () => {
        const published = await seedLearner({ lessons: 1, courseStatus: 'published' });
        const draft = await seedLearner({ lessons: 1, courseStatus: 'draft' });
        mocks.auth.mockResolvedValue({ user: { id: published.userId, role: 'admin' } });

        const blocked = await deleteLessonRoute(
            new Request(`http://localhost/api/admin/lessons/${published.lessonIds[0]}`, { method: 'DELETE' }),
            { params: Promise.resolve({ lessonId: published.lessonIds[0] }) },
        );
        expect(blocked.status).toBe(409);
        expect(await blocked.json()).toMatchObject({ code: 'LAST_LESSON_PUBLISHED_COURSE' });
        expect(await db.select().from(lessons).where(eq(lessons.courseId, published.courseId))).toHaveLength(1);

        const allowed = await deleteLessonRoute(
            new Request(`http://localhost/api/admin/lessons/${draft.lessonIds[0]}`, { method: 'DELETE' }),
            { params: Promise.resolve({ lessonId: draft.lessonIds[0] }) },
        );
        expect(allowed.status).toBe(200);
        expect(await db.select().from(lessons).where(eq(lessons.courseId, draft.courseId))).toHaveLength(0);
    });

    it('recalculates progress when adding a lesson without revoking existing completedAt', async () => {
        const a = await seedLearner({ lessons: 2 });
        mocks.auth.mockResolvedValue({ user: { id: a.userId, role: 'admin' } });

        // Complete both lessons so completedAt is set.
        await complete(a.userId, a.lessonIds[0]);
        await complete(a.userId, a.lessonIds[1]);
        const before = await enrollmentOf(a.userId, a.courseId);
        expect(before.progressPercent).toBe(100);
        expect(before.completedAt).toBeInstanceOf(Date);

        // Add a third lesson: progressPercent recalculates (2/3 = 67%), completedAt stays preserved.
        const res = await createLessonRoute(
            new Request(`http://localhost/api/admin/courses/${a.courseId}/lessons`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: 'Bonus Lesson' }),
            }),
            { params: Promise.resolve({ id: a.courseId }) },
        );
        expect(res.status).toBe(201);

        const after = await enrollmentOf(a.userId, a.courseId);
        expect(after.progressPercent).toBe(67);
        expect(after.completedAt?.getTime()).toBe(before.completedAt?.getTime());
    });

    it('reconciles a stuck enrollment (all lessons completed, completedAt NULL) during certificate repair', async () => {
        const a = await seedLearner({ lessons: 2 });
        // Simulate a historical stuck state where all lessons are completed in lesson_progress
        // but enrollments.completedAt was never set (e.g., before lesson-delete recalculation).
        await db.insert(lessonProgress).values([
            { userId: a.userId, lessonId: a.lessonIds[0], completed: true },
            { userId: a.userId, lessonId: a.lessonIds[1], completed: true },
        ]);
        await db.update(enrollments).set({ progressPercent: 50, completedAt: null }).where(
            and(eq(enrollments.userId, a.userId), eq(enrollments.courseId, a.courseId)),
        );

        const repaired = await credentials.repairOwnerCertificate(a.userId, a.courseSlug);

        expect(repaired.kind).toBe('issued');
        const enrollment = await enrollmentOf(a.userId, a.courseId);
        expect(enrollment.progressPercent).toBe(100);
        expect(enrollment.completedAt).toBeInstanceOf(Date);
        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('refuses to reconcile or issue during certificate repair when lessons remain incomplete', async () => {
        const a = await seedLearner({ lessons: 2 });
        await db.insert(lessonProgress).values([
            { userId: a.userId, lessonId: a.lessonIds[0], completed: true },
        ]);

        const repaired = await credentials.repairOwnerCertificate(a.userId, a.courseSlug);

        expect(repaired).toEqual({ kind: 'not_completed' });
        expect((await enrollmentOf(a.userId, a.courseId)).completedAt).toBeNull();
        expect(await certsFor(a.userId)).toHaveLength(0);
    });

    it('keeps completed=true and highest watchTimeSeconds when a watch-time ping races completion', async () => {
        const a = await seedLearner({ lessons: 1 });

        await Promise.all([
            progress.updateLearningProgress({
                userId: a.userId,
                lessonId: a.lessonIds[0],
                completed: true,
                watchTimeSeconds: 90,
            }),
            progress.updateLearningProgress({
                userId: a.userId,
                lessonId: a.lessonIds[0],
                watchTimeSeconds: 15,
            }),
        ]);

        const [row] = await db
            .select({
                completed: lessonProgress.completed,
                watchTimeSeconds: lessonProgress.watchTimeSeconds,
            })
            .from(lessonProgress)
            .where(and(
                eq(lessonProgress.userId, a.userId),
                eq(lessonProgress.lessonId, a.lessonIds[0]),
            ));
        expect(row.completed).toBe(true);
        expect(row.watchTimeSeconds).toBe(90);

        // A later watch-time-only ping with lower watchTimeSeconds must still never regress.
        await progress.updateLearningProgress({
            userId: a.userId,
            lessonId: a.lessonIds[0],
            watchTimeSeconds: 20,
        });
        const [afterPing] = await db
            .select({
                completed: lessonProgress.completed,
                watchTimeSeconds: lessonProgress.watchTimeSeconds,
            })
            .from(lessonProgress)
            .where(and(
                eq(lessonProgress.userId, a.userId),
                eq(lessonProgress.lessonId, a.lessonIds[0]),
            ));
        expect(afterPing.completed).toBe(true);
        expect(afterPing.watchTimeSeconds).toBe(90);
    });

    it('self-heals a stuck enrollment (all lessons completed, completedAt NULL) during updateLearningProgress', async () => {
        const a = await seedLearner({ lessons: 2 });
        await db.insert(lessonProgress).values([
            { userId: a.userId, lessonId: a.lessonIds[0], completed: true, watchTimeSeconds: 30 },
            { userId: a.userId, lessonId: a.lessonIds[1], completed: true, watchTimeSeconds: 45 },
        ]);
        await db.update(enrollments).set({ progressPercent: 50, completedAt: null }).where(
            and(eq(enrollments.userId, a.userId), eq(enrollments.courseId, a.courseId)),
        );

        // Sending a watch-time ping on an already-completed lesson breaks the deadlock and issues the certificate.
        const result = await progress.updateLearningProgress({
            userId: a.userId,
            lessonId: a.lessonIds[1],
            watchTimeSeconds: 50,
        });

        expect(result.status).toBe('saved');
        if (result.status === 'saved') {
            expect(result.courseCompleted).toBe(true);
        }
        const enrollment = await enrollmentOf(a.userId, a.courseId);
        expect(enrollment.progressPercent).toBe(100);
        expect(enrollment.completedAt).toBeInstanceOf(Date);
        expect(await certsFor(a.userId)).toHaveLength(1);
    });

    it('never stamps completedAt on a revoked enrollment during certificate repair', async () => {
        const a = await seedLearner({ lessons: 1 });
        await db.insert(lessonProgress).values({
            userId: a.userId,
            lessonId: a.lessonIds[0],
            completed: true,
        });
        await db.update(enrollments).set({
            revokedAt: new Date(),
            completedAt: null,
        }).where(and(
            eq(enrollments.userId, a.userId),
            eq(enrollments.courseId, a.courseId),
        ));

        const repaired = await credentials.repairOwnerCertificate(a.userId, a.courseSlug);

        expect(repaired).toEqual({ kind: 'not_completed' });
        expect((await enrollmentOf(a.userId, a.courseId)).completedAt).toBeNull();
        expect(await certsFor(a.userId)).toHaveLength(0);
    });
});
