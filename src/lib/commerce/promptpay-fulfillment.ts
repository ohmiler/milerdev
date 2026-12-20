import { createId } from '@paralleldrive/cuid2';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { getAffectedRowsOrZero as affectedRows } from '@/lib/db/compat';
import { activePaymentColumns, type ActivePayment } from '@/lib/db/projections';
import {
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

type TargetType = 'course' | 'bundle';
type BatchStatement = Parameters<typeof db.batch>[0][number];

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
> {
  return db.transaction(async (tx) => {
    const [payment] = await tx.select(activePaymentColumns).from(payments)
      .where(eq(payments.id, paymentId));
    if (!payment) throw new PromptPayIntentError('PAYMENT_OWNER_MISMATCH');

    const claim = assertPromptPayIntentClaim(payment, { userId, targetType, now });
    if (claim.status === 'already_fulfilled') {
      return { status: claim.status, payment, amount: claim.amount };
    }

    const updateResult = await tx.update(payments).set({ status: 'verifying' })
      .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending')));
    if (affectedRows(updateResult) !== 1) {
      throw new PromptPayIntentError('PAYMENT_STATUS_VERIFYING');
    }
    return { status: 'claimed', payment: { ...payment, status: 'verifying' }, amount: claim.amount };
  });
}

export async function releasePromptPayIntent(paymentId: string): Promise<void> {
  await db.update(payments).set({ status: 'pending' })
    .where(and(eq(payments.id, paymentId), eq(payments.status, 'verifying')));
}

export async function fulfillPromptPayIntent({
  paymentId,
  userId,
  promptpayTransRef,
}: {
  paymentId: string;
  userId: string;
  promptpayTransRef: string;
}): Promise<{
  status: 'fulfilled' | 'already_fulfilled';
  payment: ActivePayment;
  enrolledCount: number;
  emailDetails: { title: string; firstCourseSlug: string; courseCount?: number } | null;
}> {
  const normalizedTransRef = typeof promptpayTransRef === 'string' ? promptpayTransRef.trim() : '';
  if (!normalizedTransRef || normalizedTransRef.length > 255) {
    throw new Error('PROMPTPAY_REFERENCE_INVALID');
  }

  const result = await db.transaction(async (tx) => {
    const [payment] = await tx.select(activePaymentColumns).from(payments)
      .where(eq(payments.id, paymentId));
    if (!payment || payment.userId !== userId || payment.method !== 'promptpay') {
      throw new Error('PAYMENT_IDENTITY_MISMATCH');
    }
    if (payment.status === 'completed') {
      return {
        status: 'already_fulfilled' as const,
        payment,
        enrolledCount: 0,
        emailDetails: null,
      };
    }
    if (payment.status !== 'verifying') throw new Error('PAYMENT_STATE_RACE');
    if (Boolean(payment.courseId) === Boolean(payment.bundleId)) {
      throw new Error('PAYMENT_TARGET_INVALID');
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
      if (includedCourses.length === 0) throw new Error('BUNDLE_HAS_NO_COURSES');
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
      throw new Error('PAYMENT_STATE_RACE');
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

  return result;
}
