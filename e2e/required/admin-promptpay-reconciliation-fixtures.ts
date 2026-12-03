import mysql, { type RowDataPacket } from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { and, eq, isNull, like, sql } from 'drizzle-orm';

import { parseE2EFixtureTarget } from '../../scripts/e2e-fixture-target';
import { enrollments, payments, users } from '../../src/lib/db/schema';
import { E2E_FIXTURES } from '../fixtures';

async function openFixtureDatabase() {
  const target = parseE2EFixtureTarget(process.env.E2E_DATABASE_URL);
  const connection = await mysql.createConnection(process.env.E2E_DATABASE_URL!);
  try {
    const [identity] = await connection.query<RowDataPacket[]>('SELECT DATABASE() AS db, @@port AS port');
    if (identity[0]?.db !== target.database || Number(identity[0]?.port) !== target.port) {
      throw new Error('E2E database identity mismatch');
    }
    return { connection, db: drizzle(connection) };
  } catch (error) {
    await connection.end();
    throw error;
  }
}

export async function promoteReconciliationAdmin(userId: string): Promise<void> {
  const { connection, db } = await openFixtureDatabase();
  try {
    const [result] = await db
      .update(users)
      .set({ role: 'admin' })
      .where(and(eq(users.id, userId), like(users.email, 'admin-reconcile-admin-%@example.test')));
    if (result.affectedRows !== 1) {
      throw new Error('Only a synthetic reconciliation admin account can be promoted');
    }
  } finally {
    await connection.end();
  }
}

export async function seedVerifyingPromptPayPayment(userId: string): Promise<{ paymentId: string }> {
  const { connection, db } = await openFixtureDatabase();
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
    await connection.end();
  }
}

export async function countActiveCourseEnrollments(userId: string, courseId: string): Promise<number> {
  const { connection, db } = await openFixtureDatabase();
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
    await connection.end();
  }
}
