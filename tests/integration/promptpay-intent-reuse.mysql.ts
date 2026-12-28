import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { bundleCourses, bundles, courses, lessons, payments, users } from '@/lib/db/schema';

/**
 * Pressing buy again on a real database: one open PromptPay attempt per product and price, and the
 * attempt handed back is the one that payment history lets the buyer attach a slip to.
 */
const mocks = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auth/rate-limit', () => ({
    consumeAuthRateLimit: vi.fn(async () => ({ success: true, remaining: 9, resetTime: Date.now() + 60_000 })),
    authRateLimitUnavailableResponse: () => new Response(null, { status: 503 }),
}));

let db: typeof import('@/lib/db').db;
let route: typeof import('@/app/api/promptpay/intents/route');
let loadPaymentRecords: typeof import('@/lib/commerce/payment-records').loadPaymentRecords;
let claimPromptPayIntent: typeof import('@/lib/commerce/promptpay-fulfillment').claimPromptPayIntent;

const suffix = randomBytes(6).toString('hex');
let counter = 0;
const id = (kind: string) => `pr-${suffix}-${kind}-${counter++}`;
const created = { users: [] as string[], courses: [] as string[], bundles: [] as string[] };

async function seedBuyer() {
    const userId = id('u');
    await db.insert(users).values({ id: userId, email: `${userId}@example.test`, name: 'Buyer' });
    created.users.push(userId);
    return userId;
}
async function seedCourse() {
    const courseId = id('c');
    await db.insert(courses).values({ id: courseId, title: 'Course', slug: courseId, price: '990.00', status: 'published' });
    await db.insert(lessons).values({ id: id('l'), courseId, title: 'Lesson', orderIndex: 0 });
    created.courses.push(courseId);
    return courseId;
}
async function seedBundle() {
    const bundleId = id('b');
    await db.insert(bundles).values({ id: bundleId, title: 'Bundle', slug: bundleId, price: '1490.00', status: 'published' });
    created.bundles.push(bundleId);
    for (const [orderIndex, courseId] of [await seedCourse(), await seedCourse()].entries()) {
        await db.insert(bundleCourses).values({ id: id('bc'), bundleId, courseId, orderIndex });
    }
    return bundleId;
}
async function buy(userId: string, target: { courseId: string } | { bundleId: string }) {
    mocks.auth.mockResolvedValue({ user: { id: userId, role: 'student' } });
    const response = await route.POST(new Request('http://localhost/api/promptpay/intents', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(target),
    }));
    return { status: response.status, body: await response.json() };
}
const paymentsOf = (userId: string) => db.select().from(payments).where(eq(payments.userId, userId));
const age = (paymentId: string, minutes: number) =>
    db.update(payments).set({ createdAt: new Date(Date.now() - minutes * 60_000) }).where(eq(payments.id, paymentId));

beforeAll(async () => {
    // Deliberately refuse owner databases and non-loopback connections.
    const { assertIsolatedIntegrationDb } = await import('./db-guard');
    assertIsolatedIntegrationDb();
    ({ db } = await import('@/lib/db'));
    route = await import('@/app/api/promptpay/intents/route');
    ({ loadPaymentRecords } = await import('@/lib/commerce/payment-records'));
    ({ claimPromptPayIntent } = await import('@/lib/commerce/promptpay-fulfillment'));
    await db.run(sql`SELECT 1`);
});

beforeEach(() => { vi.clearAllMocks(); });

afterAll(async () => {
    if (!db) return;
    // Only rows created here are removed; shared tables are never truncated.
    if (created.users.length) await db.delete(payments).where(inArray(payments.userId, created.users));
    if (created.bundles.length) {
        await db.delete(bundleCourses).where(inArray(bundleCourses.bundleId, created.bundles));
        await db.delete(bundles).where(inArray(bundles.id, created.bundles));
    }
    if (created.courses.length) {
        await db.delete(lessons).where(inArray(lessons.courseId, created.courses));
        await db.delete(courses).where(inArray(courses.id, created.courses));
    }
    if (created.users.length) await db.delete(users).where(inArray(users.id, created.users));
});

describe('buying the same product again with PromptPay', () => {
    it.each(['course', 'bundle'] as const)('hands back the open %s attempt, which still takes the slip', async (type) => {
        const userId = await seedBuyer();
        const target = type === 'course' ? { courseId: await seedCourse() } : { bundleId: await seedBundle() };

        const first = await buy(userId, target);
        const second = await buy(userId, target);

        expect([first.status, second.status]).toEqual([201, 200]);
        expect(second.body).toMatchObject({ paymentId: first.body.paymentId, expiresAt: first.body.expiresAt, resumed: true });
        expect(await paymentsOf(userId)).toHaveLength(1);
        expect(await loadPaymentRecords(userId)).toMatchObject([{ id: first.body.paymentId, canSubmitSlip: true }]);
        await expect(claimPromptPayIntent({ paymentId: second.body.paymentId, userId, targetType: type }))
            .resolves.toMatchObject({ amount: type === 'course' ? 990 : 1490 });
    });

    it('never hands back another buyer\'s attempt or one for another product', async () => {
        const [buyer, other] = [await seedBuyer(), await seedBuyer()];
        const [courseId, otherCourseId] = [await seedCourse(), await seedCourse()];
        const first = await buy(buyer, { courseId });

        const sameCourseOtherBuyer = await buy(other, { courseId });
        const otherCourseSameBuyer = await buy(buyer, { courseId: otherCourseId });

        expect([sameCourseOtherBuyer.status, otherCourseSameBuyer.status]).toEqual([201, 201]);
        expect(new Set([first, sameCourseOtherBuyer, otherCourseSameBuyer].map(({ body }) => body.paymentId)).size).toBe(3);
    });

    it('starts a new attempt at the new price, and the old one still takes the slip of money already sent', async () => {
        const userId = await seedBuyer();
        const courseId = await seedCourse();
        const first = await buy(userId, { courseId });
        await age(first.body.paymentId, 1);
        await db.update(courses).set({ price: '790.00' }).where(eq(courses.id, courseId));

        const second = await buy(userId, { courseId });

        expect(second).toMatchObject({ status: 201, body: { amount: 790, resumed: false } });
        const records = await loadPaymentRecords(userId);
        expect(records.map(({ id: paymentId, canSubmitSlip }) => [paymentId, canSubmitSlip])).toEqual([
            [second.body.paymentId, true], [first.body.paymentId, true],
        ]);
        expect(records[1].presentation.payment.description).toContain('แนบสลิปในรายการนี้');
        await expect(claimPromptPayIntent({ paymentId: first.body.paymentId, userId, targetType: 'course' }))
            .resolves.toMatchObject({ status: 'claimed', amount: 990 });
    });

    it('starts a new attempt when the open one is about to expire', async () => {
        const userId = await seedBuyer();
        const courseId = await seedCourse();
        const first = await buy(userId, { courseId });
        await age(first.body.paymentId, 21);

        const second = await buy(userId, { courseId });

        expect(second.status).toBe(201);
        expect(second.body.paymentId).not.toBe(first.body.paymentId);
    });

    it('still refuses a second attempt while a slip is being verified', async () => {
        const userId = await seedBuyer();
        const courseId = await seedCourse();
        const first = await buy(userId, { courseId });
        await claimPromptPayIntent({ paymentId: first.body.paymentId, userId, targetType: 'course' });

        expect((await buy(userId, { courseId })).status).toBe(409);
        expect(await paymentsOf(userId)).toHaveLength(1);
    });
});
