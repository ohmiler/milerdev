import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { monthBucketSql } from '@/lib/db/compat';
import { payments, users } from '@/lib/db/schema';

let db: typeof import('@/lib/db').db;
const suffix = randomBytes(6).toString('hex');
const userId = `tz-${suffix}-u`;
const paymentBeforeMidnightBkk = `tz-${suffix}-p1`;
const paymentAtMidnightBkk = `tz-${suffix}-p2`;

beforeAll(async () => {
  const { assertIsolatedIntegrationDb } = await import('./db-guard');
  assertIsolatedIntegrationDb();
  ({ db } = await import('@/lib/db'));
  await db.run(sql`SELECT 1`);

  await db.insert(users).values({
    id: userId,
    email: `${userId}@example.test`,
    name: 'TZ Learner',
    role: 'student',
  });
  await db.insert(payments).values([
    {
      id: paymentBeforeMidnightBkk,
      userId,
      amount: '990.00',
      currency: 'THB',
      method: 'promptpay',
      status: 'completed',
      // 2026-01-31 23:59:59.999 Asia/Bangkok (UTC+7) -> still January
      createdAt: new Date('2026-01-31T16:59:59.999Z'),
    },
    {
      id: paymentAtMidnightBkk,
      userId,
      amount: '1290.00',
      currency: 'THB',
      method: 'promptpay',
      status: 'completed',
      // 2026-02-01 00:00:00.000 Asia/Bangkok (UTC+7) -> already February
      createdAt: new Date('2026-01-31T17:00:00.000Z'),
    },
  ]);
});

afterAll(async () => {
  if (!db) return;
  await db.delete(payments).where(inArray(payments.id, [paymentBeforeMidnightBkk, paymentAtMidnightBkk]));
  await db.delete(users).where(eq(users.id, userId));
});

describe('monthBucketSql Thailand UTC+7 grouping on real SQLite', () => {
  it('groups timestamps across the 17:00 UTC (00:00 ICT) month rollover into the Thailand month', async () => {
    const rows = await db
      .select({
        id: payments.id,
        month: monthBucketSql(payments.createdAt),
      })
      .from(payments)
      .where(inArray(payments.id, [paymentBeforeMidnightBkk, paymentAtMidnightBkk]));

    const byId = new Map(rows.map((row) => [row.id, row.month]));
    expect(byId.get(paymentBeforeMidnightBkk)).toBe('2026-01');
    expect(byId.get(paymentAtMidnightBkk)).toBe('2026-02');
  });
});
