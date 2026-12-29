import { eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { paymentCourseGrants } from '@/lib/db/schema';

type Executor = typeof db;

/** The courses a payment was recorded as granting. */
export async function grantedCourseIds(executor: Executor, paymentId: string): Promise<string[]> {
  const rows = await executor
    .select({ courseId: paymentCourseGrants.courseId })
    .from(paymentCourseGrants)
    .where(eq(paymentCourseGrants.paymentId, paymentId));
  return rows.map((row) => row.courseId);
}
