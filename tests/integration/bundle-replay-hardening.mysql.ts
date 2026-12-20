import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import {
  auditLogs,
  bundleCourses,
  bundles,
  courses,
  enrollments,
  lessons,
  paymentCourseGrants,
  payments,
  users,
} from '@/lib/db/schema';
import { BUNDLE_ACCESS_WITHDRAWN_MESSAGE } from '@/lib/learning/enrollment-access';

/**
 * Real-MySQL hardening tests for commerce security guarantees:
 * (a) Stripe return replay after adding a new course to a bundle never grants the newly added
 *     course or mutates payment_course_grants, while still repairing missing originally-granted rows.
 * (b) POST /api/bundles/enroll rejects paid bundles even with a completed paymentId (402)
 *     and blocks revoked-course free bundles (403).
 * (c) fulfillManualPayment persists promptpayTransRef and rejects duplicate references.
 * (d) Concurrent dual refund of overlapping payments serializes on peer payments and removes
 *     the enrollment cleanly without deadlocking or leaving an orphaned enrollment.
 */

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  retrieve: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn(), logEvent: vi.fn() }));
vi.mock('@/lib/notifications/email', () => ({
  sendEnrollmentEmail: vi.fn().mockResolvedValue(undefined),
  sendPaymentConfirmation: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/commerce/stripe', () => ({
  stripe: { checkout: { sessions: { retrieve: mocks.retrieve } } },
}));

let db: typeof import('@/lib/db').db;
let fulfillStripe: typeof import('@/lib/commerce/payment-fulfillment').fulfillStripeCheckoutSession;
let fulfillManual: typeof import('@/lib/commerce/payment-fulfillment').fulfillManualPayment;
let loadPaymentReturn: typeof import('@/lib/commerce/payment-return').loadPaymentReturn;
let bundleEnrollRoute: typeof import('@/app/api/bundles/enroll/route');
let adminPaymentRoute: typeof import('@/app/api/admin/payments/[id]/route');

const suffix = randomBytes(6).toString('hex');
let counter = 0;
const id = (kind: string) => `bh-${suffix}-${kind}-${counter++}`;
const created = {
  users: [] as string[],
  courses: [] as string[],
  bundles: [] as string[],
  payments: [] as string[],
};
let adminId = '';

const asAdmin = () => mocks.auth.mockResolvedValue({
  user: { id: adminId, role: 'admin', name: 'Admin', email: `${adminId}@example.test` },
});
const asLearner = (userId: string) => mocks.auth.mockResolvedValue({
  user: { id: userId, role: 'student', name: 'Learner', email: `${userId}@example.test` },
});

async function seedStudent() {
  const userId = id('u');
  await db.insert(users).values({
    id: userId,
    email: `${userId}@example.test`,
    name: 'Learner',
    role: 'student',
  });
  created.users.push(userId);
  return userId;
}

async function seedCourse(label: string, price = '990.00') {
  const courseId = id(label);
  await db.insert(courses).values({
    id: courseId,
    title: `Course ${courseId}`,
    slug: `course-${courseId}`,
    price,
    status: 'published',
  });
  created.courses.push(courseId);
  await db.insert(lessons).values({
    id: id('l'),
    courseId,
    title: 'Lesson 1',
    orderIndex: 0,
  });
  return courseId;
}

async function seedBundle(courseIds: string[], price = '1990.00') {
  const bundleId = id('b');
  const slug = `bundle-${bundleId}`;
  await db.insert(bundles).values({
    id: bundleId,
    title: `Bundle ${bundleId}`,
    slug,
    price,
    status: 'published',
  });
  created.bundles.push(bundleId);
  await db.insert(bundleCourses).values(courseIds.map((courseId, orderIndex) => ({
    id: id('bc'),
    bundleId,
    courseId,
    orderIndex,
  })));
  return { bundleId, slug };
}

async function seedPayment(opts: {
  userId: string;
  courseId?: string;
  bundleId?: string;
  amount?: string;
  method: 'stripe' | 'promptpay' | 'bank_transfer';
  status: 'pending' | 'verifying' | 'completed';
}) {
  const paymentId = id('p');
  await db.insert(payments).values({
    id: paymentId,
    userId: opts.userId,
    courseId: opts.courseId ?? null,
    bundleId: opts.bundleId ?? null,
    amount: opts.amount ?? (opts.bundleId ? '1990.00' : '990.00'),
    currency: 'THB',
    method: opts.method,
    status: opts.status,
  });
  created.payments.push(paymentId);
  return paymentId;
}

const isEnrolled = async (userId: string, courseId: string) => {
  const rows = await db
    .select()
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)));
  return rows.length === 1 && rows[0].revokedAt === null;
};

const grantsOf = async (paymentId: string) =>
  (await db
    .select({ courseId: paymentCourseGrants.courseId })
    .from(paymentCourseGrants)
    .where(eq(paymentCourseGrants.paymentId, paymentId)))
    .map((row) => row.courseId)
    .sort();

const putAdminPayment = (paymentId: string, body: Record<string, unknown>) =>
  adminPaymentRoute.PUT(
    new Request(`http://localhost/api/admin/payments/${paymentId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: paymentId }) },
  );

beforeAll(async () => {
  // Deliberately refuse owner databases and non-loopback connections.
    const { assertIsolatedIntegrationDb } = await import('./db-guard');
    assertIsolatedIntegrationDb();
  ({ db } = await import('@/lib/db'));
  ({
    fulfillStripeCheckoutSession: fulfillStripe,
    fulfillManualPayment: fulfillManual,
  } = await import('@/lib/commerce/payment-fulfillment'));
  ({ loadPaymentReturn } = await import('@/lib/commerce/payment-return'));
  bundleEnrollRoute = await import('@/app/api/bundles/enroll/route');
  adminPaymentRoute = await import('@/app/api/admin/payments/[id]/route');
  await db.run(sql`SELECT 1`);

  adminId = id('admin');
  await db.insert(users).values({
    id: adminId,
    email: `${adminId}@example.test`,
    name: 'Admin',
    role: 'admin',
  });
  created.users.push(adminId);
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterAll(async () => {
  if (!db) return;
  await db.delete(auditLogs).where(or(
    inArray(auditLogs.entityId, [...created.payments, ...created.bundles, 'none']),
    eq(auditLogs.userId, adminId),
  ));
  if (created.users.length) {
    await db.delete(enrollments).where(inArray(enrollments.userId, created.users));
  }
  if (created.payments.length) {
    await db.delete(payments).where(inArray(payments.id, created.payments));
  }
  if (created.bundles.length) {
    await db.delete(bundleCourses).where(inArray(bundleCourses.bundleId, created.bundles));
    await db.delete(bundles).where(inArray(bundles.id, created.bundles));
  }
  if (created.courses.length) {
    await db.delete(lessons).where(inArray(lessons.courseId, created.courses));
    await db.delete(courses).where(inArray(courses.id, created.courses));
  }
  if (created.users.length) {
    await db.delete(users).where(inArray(users.id, created.users));
  }
});

describe('bundle replay, enroll, manual transRef, and concurrent refund hardening on real MySQL', () => {
  it('never grants newly added bundle courses or mutates payment_course_grants on Stripe return replay', async () => {
    const studentId = await seedStudent();
    const courseA = await seedCourse('a');
    const courseB = await seedCourse('b');
    const courseC = await seedCourse('c');
    const { bundleId, slug } = await seedBundle([courseA, courseB]);
    const paymentId = await seedPayment({
      userId: studentId,
      bundleId,
      method: 'stripe',
      status: 'pending',
    });

    const sessionId = `cs_${suffix}_${paymentId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const session = {
      id: sessionId,
      payment_status: 'paid',
      amount_total: 199000,
      currency: 'thb',
      payment_intent: `pi_${suffix}_${paymentId}`,
      metadata: { paymentId, userId: studentId, type: 'bundle', bundleId },
    } as unknown as Stripe.Checkout.Session;

    expect((await fulfillStripe({ session })).status).toBe('fulfilled');
    expect(await grantsOf(paymentId)).toEqual([courseA, courseB].sort());
    expect(await isEnrolled(studentId, courseA)).toBe(true);
    expect(await isEnrolled(studentId, courseB)).toBe(true);

    // Admin adds a new course C to the bundle after the buyer already completed checkout.
    await db.insert(bundleCourses).values({
      id: id('bc'),
      bundleId,
      courseId: courseC,
      orderIndex: 2,
    });

    // Simulate a Stripe payment-success page replay AND direct fulfillment replay.
    mocks.retrieve.mockResolvedValue(session);
    const returned = await loadPaymentReturn(studentId, 'bundle', slug, sessionId);
    expect(returned?.id).toBe(paymentId);
    expect((await fulfillStripe({ session })).status).toBe('already_fulfilled');

    // Buyer must NOT receive course C and recorded grants must stay frozen to {A, B}.
    expect(await isEnrolled(studentId, courseC)).toBe(false);
    expect(await grantsOf(paymentId)).toEqual([courseA, courseB].sort());

    // Repair still works strictly for the originally granted courses.
    await db.delete(enrollments).where(and(eq(enrollments.userId, studentId), eq(enrollments.courseId, courseB)));
    expect(await isEnrolled(studentId, courseB)).toBe(false);

    await loadPaymentReturn(studentId, 'bundle', slug, sessionId);
    expect(await isEnrolled(studentId, courseB)).toBe(true);
    expect(await isEnrolled(studentId, courseC)).toBe(false);
    expect(await grantsOf(paymentId)).toEqual([courseA, courseB].sort());
  });

  it('rejects paid bundles with paymentId (402) and blocks revoked-course free bundles (403) on POST /api/bundles/enroll', async () => {
    // 1. Paid bundle with a completed paymentId must return 402 and grant nothing.
    const paidStudent = await seedStudent();
    const paidCourse = await seedCourse('paid');
    const { bundleId: paidBundleId } = await seedBundle([paidCourse], '1490.00');
    const paidPaymentId = await seedPayment({
      userId: paidStudent,
      bundleId: paidBundleId,
      amount: '1490.00',
      method: 'promptpay',
      status: 'completed',
    });

    asLearner(paidStudent);
    const paidRes = await bundleEnrollRoute.POST(new Request('http://localhost/api/bundles/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bundleId: paidBundleId, paymentId: paidPaymentId }),
    }));
    expect(paidRes.status).toBe(402);
    expect(await isEnrolled(paidStudent, paidCourse)).toBe(false);
    expect(await grantsOf(paidPaymentId)).toEqual([]);

    // 2. Free bundle containing a revoked course must return 403 and enroll nothing.
    const freeStudent = await seedStudent();
    const revokedCourse = await seedCourse('revoked', '0.00');
    const otherCourse = await seedCourse('other', '0.00');
    const { bundleId: freeBundleId } = await seedBundle([revokedCourse, otherCourse], '0.00');
    await db.insert(enrollments).values({
      id: id('enr'),
      userId: freeStudent,
      courseId: revokedCourse,
      revokedAt: new Date(),
    });

    asLearner(freeStudent);
    const freeRes = await bundleEnrollRoute.POST(new Request('http://localhost/api/bundles/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bundleId: freeBundleId }),
    }));
    expect(freeRes.status).toBe(403);
    expect(await freeRes.json()).toEqual({ error: BUNDLE_ACCESS_WITHDRAWN_MESSAGE });
    expect(await isEnrolled(freeStudent, revokedCourse)).toBe(false);
    expect(await isEnrolled(freeStudent, otherCourse)).toBe(false);
  });

  it('persists promptpayTransRef on fulfillManualPayment and rejects duplicates (409 via admin API)', async () => {
    const student1 = await seedStudent();
    const student2 = await seedStudent();
    const courseA = await seedCourse('manual');
    const payment1 = await seedPayment({
      userId: student1,
      courseId: courseA,
      method: 'promptpay',
      status: 'pending',
    });
    const payment2 = await seedPayment({
      userId: student2,
      courseId: courseA,
      method: 'bank_transfer',
      status: 'verifying',
    });
    const transRef = `manual-ref-${suffix}`;

    const first = await fulfillManual({
      paymentId: payment1,
      actorId: adminId,
      reason: 'verified against bank statement',
      promptpayTransRef: `  ${transRef}  `,
    });
    expect(first.status).toBe('fulfilled');
    const [row1] = await db.select().from(payments).where(eq(payments.id, payment1));
    expect(row1.status).toBe('completed');
    expect(row1.promptpayTransRef).toBe(transRef);
    expect(await isEnrolled(student1, courseA)).toBe(true);

    // Direct duplicate attempt fails cleanly without mutating payment2 or granting access.
    const dupDirect = await fulfillManual({
      paymentId: payment2,
      actorId: adminId,
      reason: 'duplicate slip reference check',
      promptpayTransRef: transRef,
    });
    expect(dupDirect).toEqual({
      status: 'rejected',
      code: 'DUPLICATE_SLIP_REFERENCE',
      retryable: false,
    });

    // API duplicate attempt maps to HTTP 409.
    asAdmin();
    const dupApi = await putAdminPayment(payment2, {
      status: 'completed',
      reason: 'duplicate slip via admin api',
      promptpayTransRef: transRef,
    });
    expect(dupApi.status).toBe(409);
    expect(await dupApi.json()).toEqual({ error: 'DUPLICATE_SLIP_REFERENCE' });

    const [row2] = await db.select().from(payments).where(eq(payments.id, payment2));
    expect(row2.status).toBe('verifying');
    expect(row2.promptpayTransRef).toBeNull();
    expect(await isEnrolled(student2, courseA)).toBe(false);
  });

  it.each([1, 2, 3])('serializes concurrent dual refunds of overlapping payments and removes the enrollment (run %i)', async () => {
    const studentId = await seedStudent();
    const courseA = await seedCourse('overlap-a');
    const courseB = await seedCourse('overlap-b');
    const { bundleId } = await seedBundle([courseA, courseB]);

    const directPayment = await seedPayment({
      userId: studentId,
      courseId: courseA,
      method: 'promptpay',
      status: 'pending',
    });
    const bundlePayment = await seedPayment({
      userId: studentId,
      bundleId,
      method: 'promptpay',
      status: 'pending',
    });

    expect((await fulfillManual({
      paymentId: directPayment,
      actorId: adminId,
      reason: 'approve direct payment',
    })).status).toBe('fulfilled');
    expect((await fulfillManual({
      paymentId: bundlePayment,
      actorId: adminId,
      reason: 'approve overlapping bundle payment',
    })).status).toBe('fulfilled');

    expect(await isEnrolled(studentId, courseA)).toBe(true);
    expect(await isEnrolled(studentId, courseB)).toBe(true);

    asAdmin();
    const [res1, res2] = await Promise.all([
      putAdminPayment(directPayment, { status: 'refunded', reason: 'concurrent refund 1' }),
      putAdminPayment(bundlePayment, { status: 'refunded', reason: 'concurrent refund 2' }),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const paymentRows = await db
      .select({ id: payments.id, status: payments.status })
      .from(payments)
      .where(inArray(payments.id, [directPayment, bundlePayment]));
    expect(paymentRows.every((row) => row.status === 'refunded')).toBe(true);

    // Neither course may remain orphaned after both overlapping payments are refunded.
    expect(await isEnrolled(studentId, courseA)).toBe(false);
    expect(await isEnrolled(studentId, courseB)).toBe(false);
  });

  it('writes zero enrollments, grants, or false audit logs when fulfillManualPayment loses a state race', async () => {
    const studentId = await seedStudent();
    const courseA = await seedCourse('manual-race-a');
    const courseB = await seedCourse('manual-race-b');
    const { bundleId } = await seedBundle([courseA, courseB]);
    const paymentId = await seedPayment({
      userId: studentId,
      bundleId,
      method: 'promptpay',
      status: 'pending',
    });

    const realBatch = db.batch.bind(db);
    const batchSpy = vi.spyOn(db, 'batch').mockImplementationOnce(async (statements) => {
      await db.update(payments).set({ status: 'refunded' }).where(eq(payments.id, paymentId));
      return realBatch(statements);
    });

    try {
      const result = await fulfillManual({
        paymentId,
        actorId: adminId,
        reason: 'manual approval that loses race',
      });
      expect(result).toEqual({ status: 'rejected', code: 'PAYMENT_STATE_RACE', retryable: true });
    } finally {
      batchSpy.mockRestore();
    }

    expect(await isEnrolled(studentId, courseA)).toBe(false);
    expect(await isEnrolled(studentId, courseB)).toBe(false);
    expect(await grantsOf(paymentId)).toEqual([]);
    const logs = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, 'payment'), eq(auditLogs.entityId, paymentId)));
    expect(logs).toHaveLength(0);
  });

  it('records exactly one manual-approval audit log when two admins race in the same millisecond', async () => {
    const studentId = await seedStudent();
    const courseA = await seedCourse('same-ms-a');
    const courseB = await seedCourse('same-ms-b');
    const { bundleId } = await seedBundle([courseA, courseB]);
    const paymentId = await seedPayment({
      userId: studentId,
      bundleId,
      method: 'promptpay',
      status: 'pending',
    });

    const fixedNow = new Date('2026-12-20T12:00:00.000Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(fixedNow);

    try {
      const [r1, r2] = await Promise.all([
        fulfillManual({ paymentId, actorId: adminId, reason: 'concurrent admin approval 1' }),
        fulfillManual({ paymentId, actorId: adminId, reason: 'concurrent admin approval 2' }),
      ]);
      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual(['fulfilled', 'rejected']);
    } finally {
      vi.useRealTimers();
    }

    expect(await isEnrolled(studentId, courseA)).toBe(true);
    expect(await isEnrolled(studentId, courseB)).toBe(true);
    expect(await grantsOf(paymentId)).toEqual([courseA, courseB].sort());
    const logs = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, 'payment'), eq(auditLogs.entityId, paymentId)));
    expect(logs).toHaveLength(1);
  });
});
