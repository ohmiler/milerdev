import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import {
  auditLogs,
  bundleCourses,
  bundles,
  courses,
  enrollments,
  lessons,
  payments,
  stripeEvents,
  users,
} from '@/lib/db/schema';

/**
 * Real-MySQL integration tests for Stripe `charge.refunded` and `charge.dispute.created`
 * webhook handlers: row locking, replay dedupe, multi-payment entitlement preservation,
 * bundle grant revocation, revoked-row preservation, audit logs, and re-enrollment blocking.
 */

let db: typeof import('@/lib/db').db;
let fulfillStripe: typeof import('@/lib/commerce/payment-fulfillment').fulfillStripeCheckoutSession;
let expireStripe: typeof import('@/lib/commerce/payment-fulfillment').expireStripeCheckoutSession;
let handleRefund: typeof import('@/lib/commerce/stripe-refund-handler').handleStripeChargeRefunded;
let handleDispute: typeof import('@/lib/commerce/stripe-refund-handler').handleStripeChargeDisputeCreated;
let loadOrderReview: typeof import('@/lib/commerce/order-review').loadOrderReview;

const suffix = randomBytes(6).toString('hex');
let counter = 0;
const id = (kind: string) => `sr-${suffix}-${kind}-${counter++}`;
const created = {
  users: [] as string[],
  courses: [] as string[],
  bundles: [] as string[],
  payments: [] as string[],
  events: [] as string[],
};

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

async function seedCourse(label = 'c') {
  const courseId = id(label);
  await db.insert(courses).values({
    id: courseId,
    title: `Course ${courseId}`,
    slug: `course-${courseId}`,
    price: '990.00',
    status: 'published',
  });
  await db.insert(lessons).values({
    id: id('l'),
    courseId,
    title: 'Lesson 1',
    orderIndex: 0,
  });
  created.courses.push(courseId);
  return courseId;
}

async function seedBundle(courseIds: string[]) {
  const bundleId = id('b');
  await db.insert(bundles).values({
    id: bundleId,
    title: `Bundle ${bundleId}`,
    slug: `bundle-${bundleId}`,
    price: '1490.00',
    status: 'published',
  });
  created.bundles.push(bundleId);
  await db.insert(bundleCourses).values(
    courseIds.map((courseId, orderIndex) => ({
      id: id('bc'),
      bundleId,
      courseId,
      orderIndex,
    })),
  );
  return bundleId;
}

async function completeStripeCoursePurchase(userId: string, courseId: string) {
  const paymentId = id('p');
  const paymentIntentId = `pi_${suffix}_${paymentId}`;
  await db.insert(payments).values({
    id: paymentId,
    userId,
    courseId,
    bundleId: null,
    amount: '990.00',
    currency: 'THB',
    method: 'stripe',
    status: 'pending',
  });
  created.payments.push(paymentId);

  const session = {
    payment_status: 'paid',
    amount_total: 99_000,
    currency: 'thb',
    payment_intent: paymentIntentId,
    metadata: { paymentId, userId, type: 'course', courseId },
  } as unknown as Stripe.Checkout.Session;

  const checkoutEvent = { id: `evt_${suffix}_cs_${paymentId}`, type: 'checkout.session.completed' };
  created.events.push(checkoutEvent.id);

  const res = await fulfillStripe({ session, event: checkoutEvent });
  expect(res.status).toBe('fulfilled');

  return { paymentId, paymentIntentId, session };
}

async function completeStripeBundlePurchase(userId: string, bundleId: string) {
  const paymentId = id('p');
  const paymentIntentId = `pi_${suffix}_${paymentId}`;
  await db.insert(payments).values({
    id: paymentId,
    userId,
    courseId: null,
    bundleId,
    amount: '1490.00',
    currency: 'THB',
    method: 'stripe',
    status: 'pending',
  });
  created.payments.push(paymentId);

  const session = {
    payment_status: 'paid',
    amount_total: 149_000,
    currency: 'thb',
    payment_intent: paymentIntentId,
    metadata: { paymentId, userId, type: 'bundle', bundleId },
  } as unknown as Stripe.Checkout.Session;

  const checkoutEvent = { id: `evt_${suffix}_bs_${paymentId}`, type: 'checkout.session.completed' };
  created.events.push(checkoutEvent.id);

  const res = await fulfillStripe({ session, event: checkoutEvent });
  expect(res.status).toBe('fulfilled');

  return { paymentId, paymentIntentId, session };
}

function makeCharge(paymentIntentId: string, overrides: Partial<Stripe.Charge> = {}): Stripe.Charge {
  return {
    id: `ch_${suffix}_${counter++}`,
    object: 'charge',
    amount: 99_000,
    amount_refunded: 99_000,
    refunded: true,
    payment_intent: paymentIntentId,
    ...overrides,
  } as unknown as Stripe.Charge;
}

function makeDispute(paymentIntentId: string, overrides: Partial<Stripe.Dispute> = {}): Stripe.Dispute {
  return {
    id: `dp_${suffix}_${counter++}`,
    object: 'dispute',
    payment_intent: paymentIntentId,
    ...overrides,
  } as unknown as Stripe.Dispute;
}

function makeEvent(type: 'charge.refunded' | 'charge.dispute.created', label: string) {
  const event = { id: `evt_${suffix}_${label}_${counter++}`, type };
  created.events.push(event.id);
  return event;
}

const enrollmentRows = (userId: string, courseId: string) =>
  db.select().from(enrollments).where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)));

const paymentStatus = async (paymentId: string) =>
  (await db.select({ status: payments.status }).from(payments).where(eq(payments.id, paymentId)))[0]?.status;

const paymentAuditRows = (paymentId: string) =>
  db.select().from(auditLogs).where(and(eq(auditLogs.entityType, 'payment'), eq(auditLogs.entityId, paymentId)));

beforeAll(async () => {
  // Deliberately refuse owner databases and non-loopback connections.
  const target = new URL(process.env.DATABASE_URL ?? 'invalid');
  if (target.protocol !== 'mysql:' || target.hostname !== '127.0.0.1' || target.pathname !== '/milerdev_e2e') {
    throw new Error('Stripe refund/dispute integration tests require the dedicated loopback milerdev_e2e database');
  }
  ({ db } = await import('@/lib/db'));
  ({
    fulfillStripeCheckoutSession: fulfillStripe,
    expireStripeCheckoutSession: expireStripe,
  } = await import('@/lib/commerce/payment-fulfillment'));
  ({
    handleStripeChargeRefunded: handleRefund,
    handleStripeChargeDisputeCreated: handleDispute,
  } = await import('@/lib/commerce/stripe-refund-handler'));
  ({ loadOrderReview } = await import('@/lib/commerce/order-review'));
  await db.execute(sql`SELECT 1`);
});

afterAll(async () => {
  if (!db) return;
  // Only rows created here are removed; shared tables are never truncated.
  if (created.payments.length) {
    await db.delete(auditLogs).where(inArray(auditLogs.entityId, created.payments));
    await db.delete(stripeEvents).where(inArray(stripeEvents.paymentId, created.payments));
  }
  if (created.events.length) {
    await db.delete(stripeEvents).where(inArray(stripeEvents.id, created.events));
  }
  if (created.users.length) {
    await db.delete(enrollments).where(inArray(enrollments.userId, created.users));
  }
  if (created.payments.length) {
    // payment_course_grants rows cascade with their payments.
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
  await db.$client.end();
});

describe('Stripe charge.refunded on real MySQL', () => {
  it('transitions a single-course payment to refunded, deletes enrollment, records stripe event, and writes audit log', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('single');
    const { paymentId, paymentIntentId } = await completeStripeCoursePurchase(userId, courseId);
    const event = makeEvent('charge.refunded', 'single');

    const result = await handleRefund({ charge: makeCharge(paymentIntentId), event });

    expect(result).toEqual({ status: 'refunded', paymentId, revokedCourseIds: [courseId] });
    expect(await paymentStatus(paymentId)).toBe('refunded');
    expect(await enrollmentRows(userId, courseId)).toHaveLength(0);
    expect(await db.select().from(stripeEvents).where(eq(stripeEvents.id, event.id))).toHaveLength(1);
    expect(await paymentAuditRows(paymentId)).toMatchObject([
      {
        userId: null,
        action: 'update',
        entityType: 'payment',
        entityId: paymentId,
        oldValue: 'status: completed',
        newValue: 'status: refunded; reason: Stripe full refund webhook',
      },
    ]);
    // A normally refunded learner can review and purchase the course again.
    expect((await loadOrderReview(userId, { courseId })).action).toBe('pay');
  });

  it('revokes all granted bundle courses even after bundle membership changes, while preserving courses backed by another completed payment', async () => {
    const userId = await seedStudent();
    const courseA = await seedCourse('ba');
    const courseB = await seedCourse('bb');
    const courseC = await seedCourse('bc');
    const bundleId = await seedBundle([courseA, courseB]);
    const { paymentId: bundlePayId, paymentIntentId } = await completeStripeBundlePurchase(userId, bundleId);

    // A separate completed payment backs courseB.
    await completeStripeCoursePurchase(userId, courseB);

    // Edit bundle membership after sale so courseA is only tracked via payment_course_grants.
    await db.delete(bundleCourses).where(and(eq(bundleCourses.bundleId, bundleId), eq(bundleCourses.courseId, courseA)));
    await db.insert(bundleCourses).values({ id: id('bc'), bundleId, courseId: courseC, orderIndex: 2 });

    const result = await handleRefund({
      charge: makeCharge(paymentIntentId, { amount: 149_000, amount_refunded: 149_000 }),
      event: makeEvent('charge.refunded', 'bundle'),
    });

    expect(result).toEqual({ status: 'refunded', paymentId: bundlePayId, revokedCourseIds: [courseA] });
    expect(await paymentStatus(bundlePayId)).toBe('refunded');
    expect(await enrollmentRows(userId, courseA)).toHaveLength(0);
    expect(await enrollmentRows(userId, courseB)).toHaveLength(1);
  });

  it('preserves an already-revoked enrollment row on full refund', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('rev');
    const { paymentId, paymentIntentId } = await completeStripeCoursePurchase(userId, courseId);
    const originalRevokedAt = new Date('2026-09-01T12:00:00.000Z');
    await db
      .update(enrollments)
      .set({ revokedAt: originalRevokedAt })
      .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)));
    const [before] = await enrollmentRows(userId, courseId);
    expect(before.revokedAt).toBeInstanceOf(Date);

    const result = await handleRefund({
      charge: makeCharge(paymentIntentId),
      event: makeEvent('charge.refunded', 'keep-revoked'),
    });

    expect(result).toEqual({ status: 'refunded', paymentId, revokedCourseIds: [] });
    expect(await paymentStatus(paymentId)).toBe('refunded');
    const rows = await enrollmentRows(userId, courseId);
    expect(rows).toHaveLength(1);
    expect(rows[0].revokedAt?.getTime()).toBe(before.revokedAt?.getTime());
  });

  it('ignores partial refunds and keeps payment completed and access intact', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('partial');
    const { paymentId, paymentIntentId } = await completeStripeCoursePurchase(userId, courseId);
    const event = makeEvent('charge.refunded', 'partial');

    const result = await handleRefund({
      charge: makeCharge(paymentIntentId, { refunded: false, amount: 99_000, amount_refunded: 50_000 }),
      event,
    });

    expect(result).toEqual({ status: 'ignored_partial_refund' });
    expect(await paymentStatus(paymentId)).toBe('completed');
    expect(await enrollmentRows(userId, courseId)).toHaveLength(1);
    expect(await db.select().from(stripeEvents).where(eq(stripeEvents.id, event.id))).toHaveLength(0);
    expect(await paymentAuditRows(paymentId)).toHaveLength(0);
  });

  it('deduplicates replayed Stripe refund event IDs and handles subsequent distinct events cleanly', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('dedupe');
    const { paymentId, paymentIntentId } = await completeStripeCoursePurchase(userId, courseId);
    const event1 = makeEvent('charge.refunded', 'dedupe-1');
    const event2 = makeEvent('charge.refunded', 'dedupe-2');

    const first = await handleRefund({ charge: makeCharge(paymentIntentId), event: event1 });
    const replay = await handleRefund({ charge: makeCharge(paymentIntentId), event: event1 });
    const distinctAfterRefund = await handleRefund({ charge: makeCharge(paymentIntentId), event: event2 });

    expect(first.status).toBe('refunded');
    expect(replay).toEqual({ status: 'replayed' });
    expect(distinctAfterRefund).toEqual({ status: 'already_handled' });
    expect(await db.select().from(stripeEvents).where(eq(stripeEvents.id, event1.id))).toHaveLength(1);
    expect(await db.select().from(stripeEvents).where(eq(stripeEvents.id, event2.id))).toHaveLength(1);
    expect(await paymentAuditRows(paymentId)).toHaveLength(1);
  });

  it('returns retryable_unfulfilled without consuming stripe_events when refund arrives before fulfillment, then succeeds on retry', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('ooo');
    const paymentId = id('p');
    const paymentIntentId = `pi_${suffix}_${paymentId}`;
    await db.insert(payments).values({
      id: paymentId,
      userId,
      courseId,
      bundleId: null,
      amount: '990.00',
      currency: 'THB',
      method: 'stripe',
      status: 'pending',
    });
    created.payments.push(paymentId);

    const refundEvent = makeEvent('charge.refunded', 'ooo-refund');
    const earlyCharge = makeCharge(paymentIntentId, { metadata: { paymentId } });

    // 1. Refund arrives first while payment is still pending (stripe_payment_id IS NULL).
    const earlyResult = await handleRefund({ charge: earlyCharge, event: refundEvent });
    expect(earlyResult).toEqual({ status: 'retryable_unfulfilled', paymentId });
    expect(await db.select().from(stripeEvents).where(eq(stripeEvents.id, refundEvent.id))).toHaveLength(0);
    expect(await paymentStatus(paymentId)).toBe('pending');

    // 2. checkout.session.completed arrives and fulfills the payment.
    const checkoutEvent = { id: `evt_${suffix}_ooo_cs_${paymentId}`, type: 'checkout.session.completed' };
    created.events.push(checkoutEvent.id);
    const fulfillRes = await fulfillStripe({
      session: {
        payment_status: 'paid',
        amount_total: 99_000,
        currency: 'thb',
        payment_intent: paymentIntentId,
        metadata: { paymentId, userId, type: 'course', courseId },
      } as unknown as Stripe.Checkout.Session,
      event: checkoutEvent,
    });
    expect(fulfillRes.status).toBe('fulfilled');

    // 3. Stripe retries the exact same refund event ID; it now refunds cleanly.
    const retryResult = await handleRefund({ charge: earlyCharge, event: refundEvent });
    expect(retryResult).toEqual({ status: 'refunded', paymentId, revokedCourseIds: [courseId] });
    expect(await paymentStatus(paymentId)).toBe('refunded');
    expect(await enrollmentRows(userId, courseId)).toHaveLength(0);
  });

  it('populates emailDetails when bundle webhook arrives after return page already recorded grants', async () => {
    const userId = await seedStudent();
    const courseA = await seedCourse('rep-a');
    const courseB = await seedCourse('rep-b');
    const bundleId = await seedBundle([courseA, courseB]);
    const { paymentId, session } = await completeStripeBundlePurchase(userId, bundleId);

    // Distinct webhook event arriving after fulfillment already committed grants.
    const replayEvent = { id: `evt_${suffix}_bundle_late_${paymentId}`, type: 'checkout.session.completed' };
    created.events.push(replayEvent.id);
    const replay = await fulfillStripe({ session, event: replayEvent });

    expect(replay.status).toBe('already_fulfilled');
    if (replay.status === 'already_fulfilled') {
      expect(replay.emailDetails).toMatchObject({
        courseCount: 2,
      });
      expect(replay.emailDetails?.firstCourseSlug).toBeTruthy();
    }
  });

  it('expires pending Stripe sessions to failed while leaving completed sessions untouched', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('exp');
    const pendingId = id('p');
    await db.insert(payments).values({
      id: pendingId,
      userId,
      courseId,
      bundleId: null,
      amount: '990.00',
      currency: 'THB',
      method: 'stripe',
      status: 'pending',
    });
    created.payments.push(pendingId);

    const expEvent = { id: `evt_${suffix}_exp_${pendingId}`, type: 'checkout.session.expired' };
    created.events.push(expEvent.id);
    const expiredRes = await expireStripe({
      session: { metadata: { paymentId: pendingId } } as unknown as Stripe.Checkout.Session,
      event: expEvent,
    });
    expect(expiredRes).toEqual({ status: 'expired', paymentId: pendingId });
    expect(await paymentStatus(pendingId)).toBe('failed');

    const { paymentId: completedId } = await completeStripeCoursePurchase(userId, courseId);
    const completedExpEvent = { id: `evt_${suffix}_exp_done_${completedId}`, type: 'checkout.session.expired' };
    created.events.push(completedExpEvent.id);
    const alreadyRes = await expireStripe({
      session: { metadata: { paymentId: completedId } } as unknown as Stripe.Checkout.Session,
      event: completedExpEvent,
    });
    expect(alreadyRes).toEqual({ status: 'already_handled' });
    expect(await paymentStatus(completedId)).toBe('completed');
  });

  it('serializes concurrent full refunds for two payments covering the same course with zero deadlocks and no orphan access', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('c1');
    const otherCourse = await seedCourse('c2');
    const bundleId = await seedBundle([courseId, otherCourse]);
    const direct = await completeStripeCoursePurchase(userId, courseId);
    const bundle = await completeStripeBundlePurchase(userId, bundleId);
    const directEvent = makeEvent('charge.refunded', 'conc-direct');
    const bundleEvent = makeEvent('charge.refunded', 'conc-bundle');

    const results = await Promise.all([
      handleRefund({
        charge: makeCharge(direct.paymentIntentId),
        event: directEvent,
      }),
      handleRefund({
        charge: makeCharge(bundle.paymentIntentId, { amount: 149_000, amount_refunded: 149_000 }),
        event: bundleEvent,
      }),
    ]);

    expect(results.map((r) => r.status)).toEqual(['refunded', 'refunded']);
    expect(await paymentStatus(direct.paymentId)).toBe('refunded');
    expect(await paymentStatus(bundle.paymentId)).toBe('refunded');
    expect(await enrollmentRows(userId, courseId)).toHaveLength(0);
    expect(await enrollmentRows(userId, otherCourse)).toHaveLength(0);
  });
});

describe('Stripe charge.dispute.created on real MySQL', () => {
  it('transitions payment to refunded, revokes enrollment with revokedAt (blocking re-enrollment), and writes audit log', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('dispute');
    const { paymentId, paymentIntentId, session } = await completeStripeCoursePurchase(userId, courseId);
    const event = makeEvent('charge.dispute.created', 'single');

    const result = await handleDispute({ dispute: makeDispute(paymentIntentId), event });

    expect(result).toEqual({ status: 'disputed', paymentId, revokedCourseIds: [courseId] });
    expect(await paymentStatus(paymentId)).toBe('refunded');

    // Enrollment row stays in place with revokedAt set instead of being deleted.
    const rows = await enrollmentRows(userId, courseId);
    expect(rows).toHaveLength(1);
    expect(rows[0].revokedAt).toBeInstanceOf(Date);

    // Re-enrollment and checkout replay stay blocked until an admin restores access.
    await expect(loadOrderReview(userId, { courseId })).rejects.toMatchObject({ status: 403 });
    expect(await fulfillStripe({ session })).toMatchObject({ status: 'rejected', code: 'PAYMENT_STATUS_REFUNDED' });

    expect(await db.select().from(stripeEvents).where(eq(stripeEvents.id, event.id))).toHaveLength(1);
    expect(await paymentAuditRows(paymentId)).toMatchObject([
      {
        userId: null,
        action: 'update',
        entityType: 'payment',
        entityId: paymentId,
        oldValue: 'status: completed',
        newValue: 'status: refunded; reason: Stripe chargeback dispute created',
      },
    ]);
  });

  it('preserves bundle courses covered by another completed payment when revoking on dispute', async () => {
    const userId = await seedStudent();
    const courseA = await seedCourse('da');
    const courseB = await seedCourse('db');
    const bundleId = await seedBundle([courseA, courseB]);
    const { paymentId: bundlePayId, paymentIntentId } = await completeStripeBundlePurchase(userId, bundleId);
    await completeStripeCoursePurchase(userId, courseB);

    const result = await handleDispute({
      dispute: makeDispute(paymentIntentId),
      event: makeEvent('charge.dispute.created', 'bundle'),
    });

    expect(result).toEqual({ status: 'disputed', paymentId: bundlePayId, revokedCourseIds: [courseA] });
    expect(await paymentStatus(bundlePayId)).toBe('refunded');

    const rowsA = await enrollmentRows(userId, courseA);
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0].revokedAt).toBeInstanceOf(Date);

    const rowsB = await enrollmentRows(userId, courseB);
    expect(rowsB).toHaveLength(1);
    expect(rowsB[0].revokedAt).toBeNull();
  });

  it('does not overwrite an existing revokedAt timestamp and deduplicates replayed dispute events', async () => {
    const userId = await seedStudent();
    const courseId = await seedCourse('dprep');
    const { paymentId, paymentIntentId } = await completeStripeCoursePurchase(userId, courseId);
    const originalRevokedAt = new Date('2026-09-02T08:30:00.000Z');
    await db
      .update(enrollments)
      .set({ revokedAt: originalRevokedAt })
      .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)));
    const [before] = await enrollmentRows(userId, courseId);
    expect(before.revokedAt).toBeInstanceOf(Date);

    const event = makeEvent('charge.dispute.created', 'replay');
    const first = await handleDispute({ dispute: makeDispute(paymentIntentId), event });
    const second = await handleDispute({ dispute: makeDispute(paymentIntentId), event });

    expect(first).toEqual({ status: 'disputed', paymentId, revokedCourseIds: [] });
    expect(second).toEqual({ status: 'replayed' });
    const rows = await enrollmentRows(userId, courseId);
    expect(rows).toHaveLength(1);
    expect(rows[0].revokedAt?.getTime()).toBe(before.revokedAt?.getTime());
    expect(await paymentAuditRows(paymentId)).toHaveLength(1);
  });
});
