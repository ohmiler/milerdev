import Stripe from 'stripe';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { activePaymentColumns, type ActivePayment } from '@/lib/db/projections';
import {
  bundleCourses,
  bundles,
  auditLogs,
  courses,
  enrollments,
  paymentCourseGrants,
  payments,
  stripeEvents,
} from '@/lib/db/schema';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import { grantedCourseIds } from '@/lib/commerce/payment-grants';
import { createAuditLogValues, type AuditContext } from '@/lib/auditLog';

type PaymentTarget =
  | { type: 'course'; itemId: string }
  | { type: 'bundle'; itemId: string };

export type ExpectedStripePayment = PaymentTarget & { userId: string };

interface StripeEventIdentity {
  id: string;
  type: string;
}

interface FulfillmentEmailDetails {
  title: string;
  courseCount?: number;
  firstCourseSlug: string;
}

export type StripeFulfillmentResult =
  | {
      status: 'fulfilled' | 'already_fulfilled';
      payment: ActivePayment;
      emailDetails: FulfillmentEmailDetails | null;
    }
  | { status: 'replayed' }
  | { status: 'rejected'; code: string; retryable: boolean };

class FulfillmentRejection extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean = false,
  ) {
    super(code);
    this.name = 'FulfillmentRejection';
  }
}

function reject(code: string, retryable = false): never {
  throw new FulfillmentRejection(code, retryable);
}

export function decimalToMinorUnits(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;

  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? '').padEnd(2, '0'));
  const minorUnits = whole * BigInt(100) + fraction;
  if (minorUnits > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(minorUnits);
}

function getPaymentIntentId(session: Stripe.Checkout.Session): string | null {
  if (typeof session.payment_intent === 'string') return session.payment_intent;
  if (session.payment_intent && typeof session.payment_intent.id === 'string') {
    return session.payment_intent.id;
  }
  return null;
}

function readSessionIdentity(
  session: Stripe.Checkout.Session,
  expected?: ExpectedStripePayment,
): { paymentId: string; userId: string; target: PaymentTarget } {
  const metadata = session.metadata ?? {};
  const paymentId = metadata.paymentId;
  const userId = metadata.userId;
  const type = metadata.type;

  if (!paymentId || !userId || (type !== 'course' && type !== 'bundle')) {
    reject('INVALID_METADATA');
  }

  const itemId = type === 'course' ? metadata.courseId : metadata.bundleId;
  if (!itemId) reject('INVALID_TARGET_METADATA');

  if (
    expected
    && (expected.userId !== userId || expected.type !== type || expected.itemId !== itemId)
  ) {
    reject('EXPECTED_TARGET_MISMATCH');
  }

  return {
    paymentId,
    userId,
    target: { type, itemId } as PaymentTarget,
  };
}

type BatchStatement = Parameters<typeof db.batch>[0][number];

function buildUnbackedEnrollmentCleanupStatement(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  params: { paymentId: string; userId: string; courseIds: readonly string[] },
): BatchStatement {
  // Defense against concurrent refund/failure races on D1 (which has no SELECT ... FOR UPDATE):
  // if the payment is no longer `completed` when this atomic batch runs, immediately remove any
  // non-revoked enrollment for these courses that is not backed by another completed payment.
  return tx.delete(enrollments).where(and(
    eq(enrollments.userId, params.userId),
    inArray(enrollments.courseId, [...params.courseIds]),
    isNull(enrollments.revokedAt),
    sql`EXISTS (SELECT 1 FROM payments WHERE id = ${params.paymentId} AND status != 'completed')`,
    sql`NOT EXISTS (
      SELECT 1 FROM payments p2
      WHERE p2.user_id = ${params.userId}
        AND p2.status = 'completed'
        AND p2.id != ${params.paymentId}
        AND (
          p2.course_id = enrollments.course_id
          OR EXISTS (
            SELECT 1 FROM payment_course_grants pcg
            WHERE pcg.payment_id = p2.id AND pcg.course_id = enrollments.course_id
          )
          OR (
            p2.bundle_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM payment_course_grants pcg2 WHERE pcg2.payment_id = p2.id)
            AND EXISTS (
              SELECT 1 FROM bundle_courses bc
              WHERE bc.bundle_id = p2.bundle_id AND bc.course_id = enrollments.course_id
            )
          )
        )
    )`,
  ));
}

/**
 * The single authority for turning a paid Stripe Checkout Session into access.
 * Metadata identifies an immutable local payment attempt; the database row is
 * then checked again and transitioned together with entitlement writes.
 */
export async function fulfillStripeCheckoutSession({
  session,
  event,
  expected,
}: {
  session: Stripe.Checkout.Session;
  event?: StripeEventIdentity;
  expected?: ExpectedStripePayment;
}): Promise<StripeFulfillmentResult> {
  if (session.payment_status !== 'paid') {
    return { status: 'rejected', code: 'SESSION_NOT_PAID', retryable: true };
  }

  let identity: ReturnType<typeof readSessionIdentity>;
  try {
    identity = readSessionIdentity(session, expected);
  } catch (error) {
    if (error instanceof FulfillmentRejection) {
      return { status: 'rejected', code: error.code, retryable: error.retryable };
    }
    throw error;
  }

  const stripeAmount = session.amount_total;
  const stripeCurrency = session.currency?.toLowerCase();
  const paymentIntentId = getPaymentIntentId(session);
  if (!Number.isSafeInteger(stripeAmount) || stripeAmount === null || !stripeCurrency || !paymentIntentId) {
    return { status: 'rejected', code: 'INCOMPLETE_STRIPE_PAYMENT', retryable: true };
  }

  let eventRecorded = false;
  try {
    const result: Extract<StripeFulfillmentResult, { payment: ActivePayment }> = await db.transaction(
      async (tx) => {
      if (event && (!event.id || !event.type)) reject('INVALID_EVENT');

      // Lock the payment row before anything else. A replay then waits for an admin refund that
      // is in flight and sees 'refunded' once it commits, instead of re-granting from a stale read
      // after the refund deleted the enrollment. Locking first also queues concurrent events for
      // one session behind a single lock rather than deadlocking on the event row's FK check.
      const [payment] = await tx
        .select(activePaymentColumns)
        .from(payments)
        .where(eq(payments.id, identity.paymentId))
        .limit(1);

      if (!payment) reject('PAYMENT_NOT_FOUND', true);

      if (payment.method !== 'stripe') reject('PAYMENT_METHOD_MISMATCH');
      if (payment.userId !== identity.userId) reject('PAYMENT_OWNER_MISMATCH');

      const isCourse = identity.target.type === 'course';
      if (
        (isCourse && (payment.courseId !== identity.target.itemId || payment.bundleId !== null))
        || (!isCourse && (payment.bundleId !== identity.target.itemId || payment.courseId !== null))
      ) {
        reject('PAYMENT_TARGET_MISMATCH');
      }

      const databaseAmount = decimalToMinorUnits(payment.amount.toString());
      if (databaseAmount === null || databaseAmount !== stripeAmount) {
        reject('PAYMENT_AMOUNT_MISMATCH');
      }
      if (payment.currency.toLowerCase() !== stripeCurrency) {
        reject('PAYMENT_CURRENCY_MISMATCH');
      }

      if (payment.status === 'refunded' || payment.status === 'failed' || payment.status === 'verifying') {
        reject(`PAYMENT_STATUS_${payment.status.toUpperCase()}`);
      }
      if (payment.status !== 'pending' && payment.status !== 'completed') {
        reject('PAYMENT_STATUS_INVALID');
      }
      if (payment.status === 'completed' && payment.stripePaymentId && payment.stripePaymentId !== paymentIntentId) {
        reject('PAYMENT_INTENT_MISMATCH');
      }

      const wasCompleted = payment.status === 'completed';

      // Resolve target courses and email metadata before mutating so all entitlement
      // writes and stripeEvents deduplication commit together in one atomic D1 batch.
      let emailDetails: FulfillmentEmailDetails | null = null;
      let courseIdsToGrant: string[] = [];
      let shouldRecordGrants = false;

      if (identity.target.type === 'course') {
        courseIdsToGrant = [identity.target.itemId];
        const course = await tx.query.courses.findFirst({
          where: eq(courses.id, identity.target.itemId),
          columns: { title: true, slug: true },
        });
        if (course) {
          emailDetails = { title: course.title, firstCourseSlug: course.slug };
        }
      } else {
        const existingGrants = wasCompleted ? await grantedCourseIds(tx, payment.id) : [];

        if (existingGrants.length > 0) {
          // Replay on an already-completed bundle payment with recorded grants:
          // repair enrollments strictly for the originally granted courses so later
          // additions to bundle_courses cannot expand entitlements on replay, and still
          // populate emailDetails so a webhook arriving after the return page sends emails.
          courseIdsToGrant = existingGrants;

          const [[bundle], grantedCourses] = await Promise.all([
            tx
              .select({ title: bundles.title })
              .from(bundles)
              .where(eq(bundles.id, identity.target.itemId))
              .limit(1),
            tx
              .select({ id: courses.id, slug: courses.slug })
              .from(courses)
              .where(inArray(courses.id, existingGrants)),
          ]);
          const firstSlug = grantedCourses.find((c) => c.id === existingGrants[0])?.slug
            ?? grantedCourses[0]?.slug
            ?? '';
          if (bundle) {
            emailDetails = {
              title: bundle.title,
              courseCount: existingGrants.length,
              firstCourseSlug: firstSlug,
            };
          }
        } else {
          const includedCourses = await tx
            .select({ courseId: bundleCourses.courseId, courseSlug: courses.slug })
            .from(bundleCourses)
            .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
            .where(eq(bundleCourses.bundleId, identity.target.itemId));

          courseIdsToGrant = includedCourses.map((course) => course.courseId);
          shouldRecordGrants = courseIdsToGrant.length > 0;

          const [bundle] = await tx
            .select()
            .from(bundles)
            .where(eq(bundles.id, identity.target.itemId))
            .limit(1);
          if (bundle) {
            emailDetails = {
              title: bundle.title,
              courseCount: includedCourses.length,
              firstCourseSlug: includedCourses[0]?.courseSlug ?? '',
            };
          }
        }
      }

      if (!wasCompleted) {
        const updateResult = await tx
          .update(payments)
          .set({ status: 'completed', stripePaymentId: paymentIntentId })
          .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending')));
        if (getAffectedRows(updateResult) !== 1) reject('PAYMENT_STATE_RACE', true);
      }

      const batchStatements: BatchStatement[] = [
        ...(event
          ? [
              tx.insert(stripeEvents).values({
                id: event.id,
                type: event.type,
                paymentId: identity.paymentId,
                processedAt: new Date(),
              }),
            ]
          : []),
        ...courseIdsToGrant.map((courseId) =>
          tx.insert(enrollments).values({ userId: identity.userId, courseId }).onConflictDoNothing(),
        ),
        ...(shouldRecordGrants
          ? [
              tx
                .insert(paymentCourseGrants)
                .values(courseIdsToGrant.map((courseId) => ({ paymentId: payment.id, courseId })))
                .onConflictDoNothing(),
            ]
          : []),
        ...(courseIdsToGrant.length > 0
          ? [
              buildUnbackedEnrollmentCleanupStatement(tx, {
                paymentId: payment.id,
                userId: identity.userId,
                courseIds: courseIdsToGrant,
              }),
            ]
          : []),
      ];

      if (batchStatements.length > 0) {
        await tx.batch(batchStatements as [BatchStatement, ...BatchStatement[]]);
      }
      if (event) {
        eventRecorded = true;
      }

      return {
        status: wasCompleted ? 'already_fulfilled' : 'fulfilled',
        payment: { ...payment, status: 'completed', stripePaymentId: paymentIntentId },
        emailDetails,
      };
    });

    return result;
  } catch (error) {
    if (event && !eventRecorded && isDuplicateKeyError(error)) {
      return { status: 'replayed' };
    }
    if (error instanceof FulfillmentRejection) {
      return { status: 'rejected', code: error.code, retryable: error.retryable };
    }
    throw error;
  }
}

export type StripeSessionExpiredResult =
  | { status: 'ignored_no_payment_id' }
  | { status: 'payment_not_found' }
  | { status: 'replayed' }
  | { status: 'already_handled' }
  | { status: 'expired'; paymentId: string };

/** Marks a local pending Stripe attempt as `failed` when Stripe expires its Checkout Session. */
export async function expireStripeCheckoutSession({
  session,
  event,
}: {
  session: Stripe.Checkout.Session;
  event: StripeEventIdentity;
}): Promise<StripeSessionExpiredResult> {
  const paymentId = session.metadata?.paymentId?.trim();
  if (!paymentId) {
    return { status: 'ignored_no_payment_id' };
  }
  if (!event.id || !event.type) {
    throw new Error('Invalid Stripe event identity');
  }

  let eventRecorded = false;
  try {
    return await db.transaction(async (tx) => {
      const [payment] = await tx
        .select(activePaymentColumns)
        .from(payments)
        .where(eq(payments.id, paymentId))
        .limit(1);

      if (!payment || payment.method !== 'stripe') {
        return { status: 'payment_not_found' as const };
      }

      if (payment.status !== 'pending') {
        await tx.insert(stripeEvents).values({
          id: event.id,
          type: event.type,
          paymentId: payment.id,
          processedAt: new Date(),
        });
        eventRecorded = true;
        return { status: 'already_handled' as const };
      }

      const [, updateResult] = await tx.batch([
        tx.insert(stripeEvents).values({
          id: event.id,
          type: event.type,
          paymentId: payment.id,
          processedAt: new Date(),
        }),
        tx
          .update(payments)
          .set({ status: 'failed' })
          .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending'))),
      ]);
      eventRecorded = true;

      if (getAffectedRows(updateResult) !== 1) {
        return { status: 'already_handled' as const };
      }

      return { status: 'expired' as const, paymentId: payment.id };
    });
  } catch (error) {
    if (!eventRecorded && isDuplicateKeyError(error)) {
      return { status: 'replayed' };
    }
    throw error;
  }
}

export type ManualPaymentFulfillmentResult =
  | { status: 'fulfilled' | 'already_fulfilled'; payment: ActivePayment; enrolledCount: number }
  | { status: 'rejected'; code: string; retryable: boolean };

/** Complete a non-Stripe payment from an explicit, audited admin action. */
export async function fulfillManualPayment({
  paymentId,
  allowedMethod,
  actorId,
  reason,
  promptpayTransRef,
  auditContext,
}: {
  paymentId: string;
  allowedMethod?: 'promptpay' | 'bank_transfer';
  actorId: string;
  reason: string;
  promptpayTransRef?: string;
  auditContext?: AuditContext;
}): Promise<ManualPaymentFulfillmentResult> {
  if (!actorId || reason.trim().length < 5) {
    return { status: 'rejected', code: 'INVALID_AUDIT_CONTEXT', retryable: false };
  }

  let normalizedTransRef: string | undefined;
  if (promptpayTransRef !== undefined) {
    const trimmed = promptpayTransRef.trim();
    if (trimmed.length === 0 || trimmed.length > 255) {
      return { status: 'rejected', code: 'INVALID_SLIP_REFERENCE', retryable: false };
    }
    normalizedTransRef = trimmed;
  }

  try {
    const result: Extract<ManualPaymentFulfillmentResult, { payment: ActivePayment }> = await db.transaction(async (tx) => {
      const [payment] = await tx
        .select(activePaymentColumns)
        .from(payments)
        .where(eq(payments.id, paymentId))
        .limit(1);

      if (!payment) reject('PAYMENT_NOT_FOUND');
      if (payment.method === 'stripe') reject('STRIPE_MANUAL_COMPLETION_FORBIDDEN');
      if (allowedMethod && payment.method !== allowedMethod) reject('PAYMENT_METHOD_MISMATCH');
      if (!payment.userId) reject('PAYMENT_OWNER_MISSING');
      if (!!payment.courseId === !!payment.bundleId) reject('PAYMENT_TARGET_INVALID');
      if (payment.status === 'refunded') reject('PAYMENT_STATUS_REFUNDED');
      if (payment.status === 'completed') {
        return { status: 'already_fulfilled', payment, enrolledCount: 0 };
      }
      if (!['pending', 'verifying', 'failed'].includes(payment.status)) {
        reject('PAYMENT_STATUS_INVALID');
      }

      let courseIdsToGrant: string[] = [];
      let isBundle = false;
      if (payment.courseId) {
        courseIdsToGrant = [payment.courseId];
      } else if (payment.bundleId) {
        isBundle = true;
        const includedCourses = await tx
          .select({ courseId: bundleCourses.courseId })
          .from(bundleCourses)
          .where(eq(bundleCourses.bundleId, payment.bundleId));
        if (includedCourses.length === 0) reject('BUNDLE_HAS_NO_COURSES');
        courseIdsToGrant = includedCourses.map((course) => course.courseId);
      }

      const batchStatements: BatchStatement[] = [
        tx
          .update(payments)
          .set({
            status: 'completed',
            retryCount: (payment.retryCount ?? 0) + 1,
            lastRetryAt: new Date(),
            ...(normalizedTransRef ? { promptpayTransRef: normalizedTransRef } : {}),
          })
          .where(and(eq(payments.id, payment.id), eq(payments.status, payment.status))),
        ...courseIdsToGrant.map((courseId) =>
          tx.insert(enrollments).values({ userId: payment.userId!, courseId }).onConflictDoNothing(),
        ),
        ...(isBundle
          ? [
              tx
                .insert(paymentCourseGrants)
                .values(courseIdsToGrant.map((courseId) => ({ paymentId: payment.id, courseId })))
                .onConflictDoNothing(),
            ]
          : []),
        ...(courseIdsToGrant.length > 0
          ? [
              buildUnbackedEnrollmentCleanupStatement(tx, {
                paymentId: payment.id,
                userId: payment.userId,
                courseIds: courseIdsToGrant,
              }),
            ]
          : []),
        tx.insert(auditLogs).values(createAuditLogValues({
          userId: actorId,
          action: 'update',
          entityType: 'payment',
          entityId: payment.id,
          oldValue: `status: ${payment.status}`,
          newValue: `status: completed; manual approval; reason: ${reason.trim()}`,
        }, auditContext ?? { ipAddress: null, userAgent: null })),
      ];

      let batchResults: unknown[];
      try {
        batchResults = await tx.batch(batchStatements as [BatchStatement, ...BatchStatement[]]);
      } catch (error) {
        if (normalizedTransRef && isDuplicateKeyError(error)) {
          reject('DUPLICATE_SLIP_REFERENCE');
        }
        throw error;
      }

      if (getAffectedRows(batchResults[0]) !== 1) reject('PAYMENT_STATE_RACE', true);

      let enrolledCount = 0;
      for (let i = 0; i < courseIdsToGrant.length; i++) {
        const affected = getAffectedRows(batchResults[1 + i]);
        if (affected === null || affected > 0) enrolledCount += 1;
      }

      return {
        status: 'fulfilled',
        payment: {
          ...payment,
          status: 'completed',
          ...(normalizedTransRef ? { promptpayTransRef: normalizedTransRef } : {}),
        },
        enrolledCount,
      };
    });

    return result;
  } catch (error) {
    if (error instanceof FulfillmentRejection) {
      return { status: 'rejected', code: error.code, retryable: error.retryable };
    }
    throw error;
  }
}
