import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import {
    bundleCourses, bundles, courses, enrollments, paymentCourseGrants, payments, users,
} from '@/lib/db/schema';
import { assertIsolatedIntegrationDb } from './db-guard';

const mocks = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn() }));
vi.mock('@/lib/notifications/email', () => ({ sendEnrollmentEmail: vi.fn().mockResolvedValue(undefined) }));

let db: typeof import('@/lib/db').db;
let fulfillStripe: typeof import('@/lib/commerce/payment-fulfillment').fulfillStripeCheckoutSession;
let enrollRoute: typeof import('@/app/api/bundles/enroll/route');

const suffix = randomBytes(6).toString('hex');
let counter = 0;
const id = (kind: string) => `rr-${suffix}-${kind}-${counter++}`;
const created = { users: [] as string[], courses: [] as string[], bundles: [] as string[], payments: [] as string[] };

async function seedStudent() {
    const studentId = id('u');
    await db.insert(users).values({ id: studentId, email: `${studentId}@example.test`, name: 'Learner', role: 'student' });
    created.users.push(studentId);
    return studentId;
}

async function seedCourse(price: string) {
    const courseId = id('c');
    await db.insert(courses).values({ id: courseId, title: courseId, slug: courseId, price, status: 'published' });
    created.courses.push(courseId);
    return courseId;
}

async function stripeCoursePurchase() {
    const [studentId, courseId] = [await seedStudent(), await seedCourse('990.00')];
    const paymentId = id('p');
    const stripePaymentId = id('pi');
    await db.insert(payments).values({
        id: paymentId, userId: studentId, courseId, amount: '990.00', currency: 'THB',
        method: 'stripe', status: 'completed', stripePaymentId, itemTitle: courseId,
    });
    created.payments.push(paymentId);
    await db.insert(enrollments).values({ id: id('e'), userId: studentId, courseId });
    const session = {
        id: id('cs'),
        payment_status: 'paid',
        payment_intent: stripePaymentId,
        amount_total: 99_000,
        currency: 'thb',
        metadata: { type: 'course', paymentId, userId: studentId, courseId },
    } as unknown as Stripe.Checkout.Session;
    return { studentId, courseIds: [courseId], paymentId, session };
}

async function bundlePurchase() {
    const studentId = await seedStudent();
    const courseIds = [await seedCourse('500.00'), await seedCourse('600.00')];
    const bundleId = id('b');
    const paymentId = id('p');
    await db.insert(bundles).values({ id: bundleId, title: bundleId, slug: bundleId, price: '800.00', status: 'published' });
    created.bundles.push(bundleId);
    await db.insert(bundleCourses).values(courseIds.map((courseId, orderIndex) => ({
        id: id('bc'), bundleId, courseId, orderIndex,
    })));
    await db.insert(payments).values({
        id: paymentId, userId: studentId, bundleId, amount: '800.00', currency: 'THB',
        method: 'stripe', status: 'completed', stripePaymentId: id('pi'), itemTitle: bundleId,
    });
    created.payments.push(paymentId);
    await db.insert(enrollments).values(courseIds.map((courseId) => ({ id: id('e'), userId: studentId, courseId })));
    return { studentId, bundleId, courseIds, paymentId };
}

async function commitAdminRefund(paymentId: string, studentId: string, courseIds: string[]) {
    await db.batch([
        db.update(payments).set({ status: 'refunded' }).where(eq(payments.id, paymentId)),
        db.delete(enrollments).where(and(eq(enrollments.userId, studentId), inArray(enrollments.courseId, courseIds))),
    ]);
}

async function paymentStatus(paymentId: string) {
    const [row] = await db.select({ status: payments.status }).from(payments).where(eq(payments.id, paymentId)).limit(1);
    return row?.status ?? null;
}

async function enrollmentCount(studentId: string) {
    const rows = await db.select({ id: enrollments.id }).from(enrollments).where(eq(enrollments.userId, studentId));
    return rows.length;
}

function enrollRequest(bundleId: string, paymentId: string) {
    return enrollRoute.POST(new Request('http://localhost/api/bundles/enroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundleId, paymentId }),
    }));
}

beforeAll(async () => {
    assertIsolatedIntegrationDb();
    ({ db } = await import('@/lib/db'));
    ({ fulfillStripeCheckoutSession: fulfillStripe } = await import('@/lib/commerce/payment-fulfillment'));
    enrollRoute = await import('@/app/api/bundles/enroll/route');
    await db.run(sql`SELECT 1`);
});

beforeEach(() => {
    vi.clearAllMocks();
});

afterAll(async () => {
    if (!db) return;
    if (created.users.length) await db.delete(enrollments).where(inArray(enrollments.userId, created.users));
    if (created.payments.length) await db.delete(payments).where(inArray(payments.id, created.payments));
    if (created.bundles.length) {
        await db.delete(bundleCourses).where(inArray(bundleCourses.bundleId, created.bundles));
        await db.delete(bundles).where(inArray(bundles.id, created.bundles));
    }
    if (created.courses.length) await db.delete(courses).where(inArray(courses.id, created.courses));
    if (created.users.length) await db.delete(users).where(inArray(users.id, created.users));
});

describe('Stripe fulfillment replay racing an admin refund', () => {
    it.each([1, 2, 3])('sees the refunded state and grants nothing (run %i)', async () => {
        const purchase = await stripeCoursePurchase();
        await commitAdminRefund(purchase.paymentId, purchase.studentId, purchase.courseIds);

        const replay = await fulfillStripe({ session: purchase.session });

        expect(replay).toMatchObject({ status: 'rejected', code: 'PAYMENT_STATUS_REFUNDED' });
        expect(await paymentStatus(purchase.paymentId)).toBe('refunded');
        expect(await enrollmentCount(purchase.studentId)).toBe(0);
    });
});

describe('POST /api/bundles/enroll rejects paid bundles instead of fulfilling from paymentId', () => {
    it('rejects a paid bundle after an admin refund and grants nothing', async () => {
        const purchase = await bundlePurchase();
        mocks.auth.mockResolvedValue({ user: { id: purchase.studentId, role: 'student' } });
        await commitAdminRefund(purchase.paymentId, purchase.studentId, purchase.courseIds);

        const res = await enrollRequest(purchase.bundleId, purchase.paymentId);

        expect(res.status).toBe(402);
        expect(await paymentStatus(purchase.paymentId)).toBe('refunded');
        expect(await enrollmentCount(purchase.studentId)).toBe(0);
        expect(await db.select().from(paymentCourseGrants).where(eq(paymentCourseGrants.paymentId, purchase.paymentId))).toEqual([]);
    });

    it('never re-grants a paid bundle via paymentId even when the payment is completed', async () => {
        const purchase = await bundlePurchase();
        await db.delete(enrollments).where(eq(enrollments.userId, purchase.studentId));
        mocks.auth.mockResolvedValue({ user: { id: purchase.studentId, role: 'student' } });

        const res = await enrollRequest(purchase.bundleId, purchase.paymentId);

        expect(res.status).toBe(402);
        expect(await enrollmentCount(purchase.studentId)).toBe(0);
        expect(await db.select().from(paymentCourseGrants).where(eq(paymentCourseGrants.paymentId, purchase.paymentId))).toEqual([]);
    });
});
