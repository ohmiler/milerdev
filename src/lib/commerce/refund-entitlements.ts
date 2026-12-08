import 'server-only';

import { and, eq, ne, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import type { ActivePayment } from '@/lib/db/projections';
import { bundleCourses, payments } from '@/lib/db/schema';
import { grantedCourseIds, hasOtherRecordedGrant } from '@/lib/commerce/payment-grants';

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Determines the exact courses granted by a payment for refund/dispute revocation.
 * When `payment_course_grants` rows exist for the payment, strictly trust those recorded
 * grants so courses later added to a bundle cannot have unrelated enrollments revoked.
 * Falls back to `bundle_courses` (or `payment.courseId`) only when no grants were recorded
 * (direct course payments or pre-grant-table legacy bundle payments).
 */
export async function collectPaymentCourseIds(
  tx: DatabaseTransaction,
  payment: Pick<ActivePayment, 'id' | 'bundleId' | 'courseId'>,
): Promise<Set<string>> {
  const recordedGrants = await grantedCourseIds(tx, payment.id);
  if (recordedGrants.length > 0) {
    return new Set(recordedGrants);
  }

  const courseIdsToCheck = new Set<string>();
  if (payment.bundleId) {
    const bCourses = await tx
      .select({ courseId: bundleCourses.courseId })
      .from(bundleCourses)
      .where(eq(bundleCourses.bundleId, payment.bundleId));
    for (const bc of bCourses) {
      courseIdsToCheck.add(bc.courseId);
    }
  } else if (payment.courseId) {
    courseIdsToCheck.add(payment.courseId);
  }

  return courseIdsToCheck;
}

/**
 * Returns true if the learner still holds another completed payment covering `courseId`
 * (direct purchase, legacy pre-grant bundle membership, or recorded `payment_course_grants`).
 */
export async function hasOtherCompletedEntitlement(
  tx: DatabaseTransaction,
  {
    userId,
    courseId,
    excludingPaymentId,
  }: {
    userId: string;
    courseId: string;
    excludingPaymentId: string;
  },
): Promise<boolean> {
  // Check 1: another completed direct course payment
  const [directPayment] = await tx
    .select({ count: sql<number>`count(*)` })
    .from(payments)
    .where(and(
      eq(payments.userId, userId),
      eq(payments.courseId, courseId),
      eq(payments.status, 'completed'),
      ne(payments.id, excludingPaymentId),
    ));
  if (Number(directPayment?.count ?? 0) > 0) return true;

  // Check 2: another legacy completed bundle payment (without recorded grants) whose
  // current bundle membership includes this course.
  const [bundlePayment] = await tx
    .select({ count: sql<number>`count(*)` })
    .from(payments)
    .innerJoin(bundleCourses, eq(payments.bundleId, bundleCourses.bundleId))
    .where(and(
      eq(payments.userId, userId),
      eq(bundleCourses.courseId, courseId),
      eq(payments.status, 'completed'),
      ne(payments.id, excludingPaymentId),
      sql`NOT EXISTS (SELECT 1 FROM payment_course_grants pcg WHERE pcg.payment_id = ${payments.id})`,
    ));
  if (Number(bundlePayment?.count ?? 0) > 0) return true;

  // Check 3: another completed payment recorded as granting this course
  return hasOtherRecordedGrant(tx, {
    userId,
    courseId,
    excludingPaymentId,
  });
}
