import { createId } from '@paralleldrive/cuid2';
import { eq } from 'drizzle-orm';

import type { AppDatabase } from '../../src/lib/db';
import * as schema from '../../src/lib/db/schema';
import { planLocalAdminWrite, type LocalAdminOptions, type LocalAdminWrite } from './plan';

/** Creates or promotes the admin using D1-compatible operations. */
export async function writeLocalAdmin(
  db: AppDatabase,
  options: LocalAdminOptions,
  passwordHash: string,
  now = new Date(),
): Promise<LocalAdminWrite> {
  const [existing] = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      emailVerifiedAt: schema.users.emailVerifiedAt,
      sessionVersion: schema.users.sessionVersion,
    })
    .from(schema.users)
    .where(eq(schema.users.email, options.email))
    .limit(1);
  const plan = planLocalAdminWrite(existing ?? null, { ...options, passwordHash, now, newId: createId() });
  if (plan.action === 'insert') {
    await db.insert(schema.users).values(plan.values);
  } else {
    await db.batch([
      db.update(schema.users).set(plan.values).where(eq(schema.users.id, plan.id)),
      db.delete(schema.authSessions).where(eq(schema.authSessions.userId, plan.id)),
    ]);
  }
  return plan;
}
