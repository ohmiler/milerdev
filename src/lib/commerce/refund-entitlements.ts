import 'server-only';

import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import type { ActivePayment } from '@/lib/db/projections';
import { bundleCourses } from '@/lib/db/schema';
import { grantedCourseIds } from '@/lib/commerce/payment-grants';

type DatabaseExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * SQL predicate evaluated inside an atomic D1 batch after a payment transitions out of `completed`,
 * returning true only when no other completed payment (direct purchase, recorded grant, or legacy
 * pre-grant bundle) still covers `courseId` for `userId`.
 */
export function noOtherCompletedEntitlementSql(params: {
  userId: string;
  courseId: string;
  excludingPaymentId: string;
}) {
  return sql`NOT EXISTS (
    SELECT 1 FROM payments p2
    WHERE p2.user_id = ${params.userId}
      AND p2.status = 'completed'
      AND p2.id != ${params.excludingPaymentId}
      AND (
        p2.course_id = ${params.courseId}
        OR EXISTS (
          SELECT 1 FROM payment_course_grants pcg
          WHERE pcg.payment_id = p2.id AND pcg.course_id = ${params.courseId}
        )
        OR (
          p2.bundle_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM payment_course_grants pcg2 WHERE pcg2.payment_id = p2.id)
          AND EXISTS (
            SELECT 1 FROM bundle_courses bc
            WHERE bc.bundle_id = p2.bundle_id AND bc.course_id = ${params.courseId}
          )
        )
      )
  )`;
}

/**
 * Determines the exact courses granted by a payment for refund/dispute revocation.
 * When `payment_course_grants` rows exist for the payment, strictly trust those recorded
 * grants so courses later added to a bundle cannot have unrelated enrollments revoked.
 * Falls back to `bundle_courses` (or `payment.courseId`) only when no grants were recorded
 * (direct course payments or pre-grant-table legacy bundle payments).
 */
export async function collectPaymentCourseIds(
  tx: DatabaseExecutor,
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
