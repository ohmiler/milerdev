import { and, eq, like } from 'drizzle-orm';
import { getAffectedRows } from '../../src/lib/db/compat';
import { users } from '../../src/lib/db/schema';
import { openE2ESqliteDb } from './e2e-db';

// Gives the synthetic accessibility account the admin role, on the isolated E2E database only.
export async function promoteAccessibilityAdmin(userId: string) {
  const { db, close } = openE2ESqliteDb();
  try {
    const result = await db.update(users).set({ role: 'admin' })
      .where(and(eq(users.id, userId), like(users.email, 'accessibility-%@example.test')));
    if (getAffectedRows(result) !== 1) throw new Error('The accessibility admin must be its own synthetic account');
  } finally {
    close();
  }
}
