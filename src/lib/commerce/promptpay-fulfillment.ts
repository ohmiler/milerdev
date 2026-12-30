import { createId } from '@paralleldrive/cuid2';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { getAffectedRowsOrZero as affectedRows } from '@/lib/db/compat';
import { activePaymentColumns, type ActivePayment } from '@/lib/db/projections';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import {
  auditLogs,
  bundleCourses,
  bundles,
  courses,
  enrollments,
  paymentCourseGrants,
  payments,
} from '@/lib/db/schema';
import {
  assertPromptPayIntentClaim,
  PromptPayIntentError,
} from '@/lib/commerce/promptpay-intent';
import { SLIP_REFUSAL_PREFIX } from '@/lib/admin/slip-refusal';
import { logError, logEvent } from '@/lib/error-handler';

type TargetType = 'course' | 'bundle';
type BatchStatement = Parameters<typeof db.batch>[0][number];

/** The payment itself cannot be completed, so trying again would give the same answer. */
class PromptPayFulfillmentError extends Error {
  constructor(code: string) {
    super(code);
    this.name = 'PromptPayFulfillmentError';
  }
}

const RETRY_DELAY_MS = 200;

/** Runs a write that is safe to repeat once more when the database fails, but not when it gave an answer. */
async function retryOnce<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PromptPayFulfillmentError || isDuplicateKeyError(error)) throw error;
    logEvent('commerce.promptpay.write_retried', 'warn');
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return work();
  }
}

export async function claimPromptPayIntent({
  paymentId,
  userId,
  targetType,
  now = new Date(),
}: {
  paymentId: string;
  userId: string;
  targetType: TargetType;
  now?: Date;
}): Promise<
  | { status: 'claimed'; payment: ActivePayment; amount: number }
  | { status: 'already_fulfilled'; payment: ActivePayment; amount: number }
  | { status: 'slip_passed'; payment: ActivePayment; amount: number; promptpayTransRef: string }
> {
  return db.transaction(async (tx) => {
    const [payment] = await tx.select(activePaymentColumns).from(payments)
      .where(eq(payments.id, paymentId));
    if (!payment) throw new PromptPayIntentError('PAYMENT_OWNER_MISMATCH');

    const claim = assertPromptPayIntentClaim(payment, { userId, targetType, now });
    if (claim.status === 'already_fulfilled') {
      return { status: claim.status, payment, amount: claim.amount };
    }
    if (claim.status === 'slip_passed') return { ...claim, payment };

    const updateResult = await tx.update(payments).set({ status: 'verifying' })
      .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending')));
    if (affectedRows(updateResult) !== 1) {
      throw new PromptPayIntentError('PAYMENT_STATUS_VERIFYING');
    }
    return { status: 'claimed', payment: { ...payment, status: 'verifying' }, amount: claim.amount };
  });
}

export async function releasePromptPayIntent(paymentId: string): Promise<void> {
  await retryOnce(async () => {
    await db.update(payments).set({ status: 'pending' })
      .where(and(eq(payments.id, paymentId), eq(payments.status, 'verifying')));
  });
}

/**
 * Leaves the reason a slip did not go through on the buyer's own payment, for the owner's queue.
 * Never throws: the buyer's answer must not depend on this note.
 */
export async function recordSlipRefusal({ paymentId, userId, reason }: {
  paymentId: string;
  userId: string;
  reason: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId,
      action: 'update',
      entityType: 'payment',
      entityId: paymentId,
      newValue: `${SLIP_REFUSAL_PREFIX}${reason}`,
    });
  } catch (error) {
    logError(error, { action: 'commerce.promptpay.refusal_record_failed' });
  }
}

type FulfillmentResult = {
  status: 'fulfilled' | 'already_fulfilled';
  payment: ActivePayment;
  enrolledCount: number;
  emailDetails: { title: string; firstCourseSlug: string; courseCount?: number } | null;
};

/**
 * Completes a payment whose slip passed every check. SlipOK accepts a slip only once, so the bank reference is
 * saved before access is given: if giving access then fails, the payment still says that it was paid, and the
 * buyer can finish it without a second check.
 */
export async function fulfillPromptPayIntent({
  paymentId,
  userId,
  promptpayTransRef,
}: {
  paymentId: string;
  userId: string;
  promptpayTransRef: string;
}): Promise<FulfillmentResult> {
  const normalizedTransRef = typeof promptpayTransRef === 'string' ? promptpayTransRef.trim() : '';
  if (!normalizedTransRef || normalizedTransRef.length > 255) {
    throw new PromptPayFulfillmentError('PROMPTPAY_REFERENCE_INVALID');
  }

  // The unique index refuses a slip that already paid for something else.
  await retryOnce(async () => {
    await db.update(payments).set({ promptpayTransRef: normalizedTransRef }).where(and(
      eq(payments.id, paymentId),
      eq(payments.userId, userId),
      eq(payments.method, 'promptpay'),
      eq(payments.status, 'verifying'),
    ));
  });
  return retryOnce(() => grantPaidAccess({ paymentId, userId, normalizedTransRef }));
}

async function grantPaidAccess({ paymentId, userId, normalizedTransRef }: {
  paymentId: string;
  userId: string;
  normalizedTransRef: string;
}): Promise<FulfillmentResult> {
  return db.transaction(async (tx) => {
    const [payment] = await tx.select(activePaymentColumns).from(payments)
      .where(eq(payments.id, paymentId));
    if (!payment || payment.userId !== userId || payment.method !== 'promptpay') {
      throw new PromptPayFulfillmentError('PAYMENT_IDENTITY_MISMATCH');
    }
    if (payment.status === 'completed') {
      return {
        status: 'already_fulfilled' as const,
        payment,
        enrolledCount: 0,
        emailDetails: null,
      };
    }
    if (payment.status !== 'verifying') throw new PromptPayFulfillmentError('PAYMENT_STATE_RACE');
    if (Boolean(payment.courseId) === Boolean(payment.bundleId)) {
      throw new PromptPayFulfillmentError('PAYMENT_TARGET_INVALID');
    }

    let courseIdsToGrant: string[] = [];
    let emailDetails: { title: string; firstCourseSlug: string; courseCount?: number } | null = null;
    if (payment.courseId) {
      courseIdsToGrant = [payment.courseId];
      const [course] = await tx.select({ title: courses.title, slug: courses.slug })
        .from(courses).where(eq(courses.id, payment.courseId)).limit(1);
      if (course) emailDetails = { title: course.title, firstCourseSlug: course.slug };
    } else if (payment.bundleId) {
      const includedCourses = await tx.select({
        courseId: bundleCourses.courseId,
        courseSlug: courses.slug,
      }).from(bundleCourses)
        .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
        .where(eq(bundleCourses.bundleId, payment.bundleId));
      if (includedCourses.length === 0) throw new PromptPayFulfillmentError('BUNDLE_HAS_NO_COURSES');
      courseIdsToGrant = includedCourses.map((course) => course.courseId);

      const [bundle] = await tx.select({ title: bundles.title })
        .from(bundles).where(eq(bundles.id, payment.bundleId)).limit(1);
      if (bundle) {
        emailDetails = {
          title: bundle.title,
          firstCourseSlug: includedCourses[0]?.courseSlug ?? '',
          courseCount: includedCourses.length,
        };
      }
    }

    const nowMs = Date.now();
    const grantGuard = and(
      eq(payments.id, payment.id),
      eq(payments.status, 'completed'),
      eq(payments.promptpayTransRef, normalizedTransRef),
    )!;
    // Chunk enrollment cleanup so even large bundles stay well below Cloudflare D1's
    // 100-bound-parameter-per-statement ceiling.
    const cleanupChunks: string[][] = [];
    for (let i = 0; i < courseIdsToGrant.length; i += 50) {
      cleanupChunks.push(courseIdsToGrant.slice(i, i + 50));
    }

    const batchStatements: BatchStatement[] = [
      tx.update(payments).set({
        status: 'completed',
        promptpayTransRef: normalizedTransRef,
        slipUrl: normalizedTransRef,
      }).where(and(eq(payments.id, payment.id), eq(payments.status, 'verifying'))),
      ...courseIdsToGrant.map((courseId) =>
        tx.insert(enrollments).values({ userId, courseId }).onConflictDoNothing(),
      ),
      ...(payment.bundleId
        ? courseIdsToGrant.map((courseId) =>
            tx
              .insert(paymentCourseGrants)
              .select(
                sql`SELECT ${createId()}, ${payment.id}, ${courseId}, ${nowMs} FROM ${payments} WHERE ${grantGuard}`,
              )
              .onConflictDoNothing({
                target: [paymentCourseGrants.paymentId, paymentCourseGrants.courseId],
              }),
          )
        : []),
      ...cleanupChunks.map((chunk) =>
        tx.delete(enrollments).where(and(
          eq(enrollments.userId, userId),
          inArray(enrollments.courseId, chunk),
          isNull(enrollments.revokedAt),
          sql`EXISTS (SELECT 1 FROM payments WHERE id = ${payment.id} AND status != 'completed')`,
          sql`NOT EXISTS (
            SELECT 1 FROM payments p2
            WHERE p2.user_id = ${userId}
              AND p2.status = 'completed'
              AND p2.id != ${payment.id}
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
        )),
      ),
    ];

    const batchResults = await tx.batch(batchStatements as [BatchStatement, ...BatchStatement[]]);
    if (affectedRows(batchResults[0]) !== 1) {
      const [raced] = await tx.select(activePaymentColumns).from(payments)
        .where(eq(payments.id, payment.id));
      if (raced?.status === 'completed') {
        return {
          status: 'already_fulfilled' as const,
          payment: raced,
          enrolledCount: 0,
          emailDetails: null,
        };
      }
      throw new PromptPayFulfillmentError('PAYMENT_STATE_RACE');
    }

    let enrolledCount = 0;
    for (let i = 0; i < courseIdsToGrant.length; i++) {
      if (affectedRows(batchResults[1 + i]) > 0) enrolledCount += 1;
    }

    return {
      status: 'fulfilled' as const,
      payment: { ...payment, status: 'completed' as const, promptpayTransRef: normalizedTransRef, slipUrl: normalizedTransRef },
      enrolledCount,
      emailDetails,
    };
  });
}
