import { and, eq, isNull, like, sql } from 'drizzle-orm';

import { getAffectedRows } from '../../src/lib/db/compat';
import { enrollments, payments, users } from '../../src/lib/db/schema';
import { E2E_FIXTURES } from '../fixtures';
import { openE2ESqliteDb } from './e2e-db';

export async function promoteReconciliationAdmin(userId: string): Promise<void> {
  const { db, close } = openE2ESqliteDb();
  try {
    const result = await db
      .update(users)
      .set({ role: 'admin' })
      .where(and(eq(users.id, userId), like(users.email, 'admin-reconcile-admin-%@example.test')));
    if (getAffectedRows(result) !== 1) {
      throw new Error('Only a synthetic reconciliation admin account can be promoted');
    }
  } finally {
    close();
  }
}

export async function seedVerifyingPromptPayPayment(userId: string): Promise<{ paymentId: string }> {
  const { db, close } = openE2ESqliteDb();
  try {
    const [learner] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), like(users.email, 'admin-reconcile-learner-%@example.test')));
    if (!learner) {
      throw new Error('Only a synthetic reconciliation learner can own the PromptPay fixture');
    }

    const paymentId = crypto.randomUUID();
    const course = E2E_FIXTURES.courses.paid;
    await db.insert(payments).values({
      id: paymentId,
      userId,
      courseId: course.id,
      itemTitle: course.title,
      amount: course.price,
      currency: 'THB',
      method: 'promptpay',
      status: 'verifying',
      retryCount: 0,
      createdAt: new Date(),
    });
    return { paymentId };
  } finally {
    close();
  }
}

export async function countActiveCourseEnrollments(userId: string, courseId: string): Promise<number> {
  const { db, close } = openE2ESqliteDb();
  try {
    const [row] = await db
      .select({ count: sql<number>`count(*)` })
      .from(enrollments)
      .where(and(
        eq(enrollments.userId, userId),
        eq(enrollments.courseId, courseId),
        isNull(enrollments.revokedAt),
      ));
    return Number(row?.count ?? 0);
  } finally {
    close();
  }
}
