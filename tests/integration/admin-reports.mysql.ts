import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { inArray } from 'drizzle-orm';

vi.mock('@/lib/auth/helpers', () => ({
  requireAdmin: async () => ({ session: { user: { id: 'admin-reports-test', role: 'admin' } } }),
}));

import { GET } from '@/app/api/admin/reports/route';
import { createNodeSqliteD1, type LocalD1Database } from '@/lib/db/node-d1-adapter';
import { courses, enrollments, payments, users } from '@/lib/db/schema';
import { assertIsolatedIntegrationDb } from './db-guard';

type Report = {
  overview: { totalRevenue: number; totalTransactions: number; totalUsers: number; totalEnrollments: number };
  recentStats: { revenue: number; newUsers: number; newEnrollments: number };
};

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
const tag = randomBytes(6).toString('hex');
const recentUser = `rep-${tag}-u1`;
const olderUser = `rep-${tag}-u2`;
const courseA = `rep-${tag}-c1`;
const courseB = `rep-${tag}-c2`;

let db: typeof import('@/lib/db').db;

/**
 * D1 refuses a bound value that is not a string, number, boolean, null or binary data.
 * The local adapter converts dates instead, so a query that only fails in production passes here.
 */
function refuseWhatD1Refuses(client: LocalD1Database): LocalD1Database {
  const { prepare } = client as unknown as {
    prepare(query: string): { bind(...values: unknown[]): unknown };
  };
  return Object.assign(client, {
    prepare(query: string) {
      const statement = prepare(query);
      const { bind } = statement;
      return Object.assign(statement, {
        bind(...values: unknown[]) {
          for (const value of values) {
            const accepted = value === null
              || ['string', 'number', 'boolean'].includes(typeof value)
              || value instanceof ArrayBuffer
              || ArrayBuffer.isView(value);
            if (!accepted) throw new Error(`D1_TYPE_ERROR: Type '${typeof value}' not supported`);
          }
          return bind(...values);
        },
      });
    },
  });
}

async function getReport(): Promise<Report> {
  const response = await GET(new Request('http://localhost/api/admin/reports?period=12'));
  expect(response.status).toBe(200);
  return response.json() as Promise<Report>;
}

beforeAll(async () => {
  const path = assertIsolatedIntegrationDb();
  (globalThis as { localD1?: LocalD1Database }).localD1 = refuseWhatD1Refuses(createNodeSqliteD1(path));
  ({ db } = await import('@/lib/db'));
});

afterAll(async () => {
  if (!db) return;
  await db.delete(payments).where(inArray(payments.userId, [recentUser, olderUser]));
  await db.delete(enrollments).where(inArray(enrollments.userId, [recentUser, olderUser]));
  await db.delete(courses).where(inArray(courses.id, [courseA, courseB]));
  await db.delete(users).where(inArray(users.id, [recentUser, olderUser]));
});

describe('GET /api/admin/reports with the value types D1 accepts', () => {
  it('loads, and counts only the last 30 days in the recent figures', async () => {
    const before = await getReport();

    await db.insert(users).values([
      { id: recentUser, email: `${recentUser}@example.test`, createdAt: daysAgo(29) },
      { id: olderUser, email: `${olderUser}@example.test`, createdAt: daysAgo(31) },
    ]);
    await db.insert(courses).values([
      { id: courseA, title: 'Report A', slug: courseA, price: '500.00' },
      { id: courseB, title: 'Report B', slug: courseB, price: '500.00' },
    ]);
    await db.insert(payments).values([
      { userId: recentUser, courseId: courseA, amount: '300.50', method: 'promptpay', status: 'completed', createdAt: daysAgo(29) },
      { userId: olderUser, courseId: courseA, amount: '500.00', method: 'stripe', status: 'completed', createdAt: daysAgo(31) },
      { userId: recentUser, courseId: courseB, amount: '999.00', method: 'promptpay', status: 'pending', createdAt: daysAgo(1) },
    ]);
    await db.insert(enrollments).values([
      { userId: recentUser, courseId: courseA, enrolledAt: daysAgo(29) },
      { userId: olderUser, courseId: courseA, enrolledAt: daysAgo(31) },
      { userId: olderUser, courseId: courseB, enrolledAt: daysAgo(2), revokedAt: daysAgo(1) },
    ]);

    const after = await getReport();

    expect(after.recentStats.revenue - before.recentStats.revenue).toBeCloseTo(300.5, 2);
    expect(after.recentStats.newUsers - before.recentStats.newUsers).toBe(1);
    expect(after.recentStats.newEnrollments - before.recentStats.newEnrollments).toBe(1);

    expect(after.overview.totalRevenue - before.overview.totalRevenue).toBeCloseTo(800.5, 2);
    expect(after.overview.totalTransactions - before.overview.totalTransactions).toBe(2);
    expect(after.overview.totalUsers - before.overview.totalUsers).toBe(2);
    expect(after.overview.totalEnrollments - before.overview.totalEnrollments).toBe(2);
  });
});
