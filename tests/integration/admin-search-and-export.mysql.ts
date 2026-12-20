import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));

import { likeContainsSql, likePrefixSql } from '@/lib/db/compat';
import { bundles, courses, enrollments, payments, users } from '@/lib/db/schema';
import { GET as exportReportsGet } from '@/app/api/admin/reports/export/route';

let db: typeof import('@/lib/db').db;
const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];
const createdBundleIds: string[] = [];
const createdPaymentIds: string[] = [];
const createdEnrollmentIds: string[] = [];

beforeAll(async () => {
  const { assertIsolatedIntegrationDb } = await import('./db-guard');
  assertIsolatedIntegrationDb();

  ({ db } = await import('@/lib/db'));
  await db.run(sql`SELECT 1`);
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({
    session: { user: { id: 'admin-export-test', role: 'admin' } },
  });
});

afterAll(async () => {
  if (!db) return;
  if (createdEnrollmentIds.length > 0) {
    await db.delete(enrollments).where(inArray(enrollments.id, createdEnrollmentIds));
  }
  if (createdPaymentIds.length > 0) {
    await db.delete(payments).where(inArray(payments.id, createdPaymentIds));
  }
  if (createdBundleIds.length > 0) {
    await db.delete(bundles).where(inArray(bundles.id, createdBundleIds));
  }
  if (createdCourseIds.length > 0) {
    await db.delete(courses).where(inArray(courses.id, createdCourseIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

describe('real SQLite/D1 escaped LIKE search and admin CSV export', () => {
  it('likeContainsSql and likePrefixSql match %, _, and \\ literally on SQLite/D1', async () => {
    const tag = randomUUID().slice(0, 8);
    const idPercent = `like-pct-${tag}`;
    const idWildcardFalse = `like-num-${tag}`;
    const idUnderscore = `like-und-${tag}`;
    const idUnderscoreFalse = `like-chr-${tag}`;
    const idBackslash = `like-bsl-${tag}`;
    const idPrefixTarget = `pfx_${tag}_match`;
    const idPrefixFalse = `pfxX${tag}Xnomatch`;

    const allIds = [
      idPercent,
      idWildcardFalse,
      idUnderscore,
      idUnderscoreFalse,
      idBackslash,
      idPrefixTarget,
      idPrefixFalse,
    ];
    createdUserIds.push(...allIds);

    await db.insert(users).values([
      { id: idPercent, email: `${idPercent}@example.test`, name: `Discount 100% ${tag}` },
      { id: idWildcardFalse, email: `${idWildcardFalse}@example.test`, name: `Discount 1000 ${tag}` },
      { id: idUnderscore, email: `${idUnderscore}@example.test`, name: `Course a_b ${tag}` },
      { id: idUnderscoreFalse, email: `${idUnderscoreFalse}@example.test`, name: `Course axb ${tag}` },
      { id: idBackslash, email: `${idBackslash}@example.test`, name: `Path foo\\bar ${tag}` },
      { id: idPrefixTarget, email: `${idPrefixTarget}@example.test`, name: 'Prefix Target' },
      { id: idPrefixFalse, email: `${idPrefixFalse}@example.test`, name: 'Prefix False' },
    ]);

    const pctMatches = await db
      .select({ id: users.id })
      .from(users)
      .where(likeContainsSql(users.name, `100% ${tag}`));
    expect(pctMatches.map((r) => r.id)).toEqual([idPercent]);

    const underscoreMatches = await db
      .select({ id: users.id })
      .from(users)
      .where(likeContainsSql(users.name, `a_b ${tag}`));
    expect(underscoreMatches.map((r) => r.id)).toEqual([idUnderscore]);

    const backslashMatches = await db
      .select({ id: users.id })
      .from(users)
      .where(likeContainsSql(users.name, `foo\\bar ${tag}`));
    expect(backslashMatches.map((r) => r.id)).toEqual([idBackslash]);

    const prefixMatches = await db
      .select({ id: users.id })
      .from(users)
      .where(likePrefixSql(users.id, `pfx_${tag}_`));
    expect(prefixMatches.map((r) => r.id)).toEqual([idPrefixTarget]);
  });

  it('courses CSV export excludes revoked enrollments and payments CSV export includes bundle title', async () => {
    const tag = randomUUID().slice(0, 8);
    const activeUserId = `exp-active-u-${tag}`;
    const revokedUserId = `exp-revoked-u-${tag}`;
    const courseId = `exp-course-${tag}`;
    const bundleId = `exp-bundle-${tag}`;
    const paymentId = `exp-pay-${tag}`;
    const activeEnrollId = `exp-enr-active-${tag}`;
    const revokedEnrollId = `exp-enr-revoked-${tag}`;

    createdUserIds.push(activeUserId, revokedUserId);
    createdCourseIds.push(courseId);
    createdBundleIds.push(bundleId);
    createdPaymentIds.push(paymentId);
    createdEnrollmentIds.push(activeEnrollId, revokedEnrollId);

    await db.insert(users).values([
      { id: activeUserId, email: `${activeUserId}@example.test`, name: 'Active Learner' },
      { id: revokedUserId, email: `${revokedUserId}@example.test`, name: 'Revoked Learner' },
    ]);
    await db.insert(courses).values({
      id: courseId,
      title: `Export Course ${tag}`,
      slug: `export-course-${tag}`,
      price: '990.00',
      status: 'published',
    });
    await db.insert(bundles).values({
      id: bundleId,
      title: `Export Bundle ${tag}`,
      slug: `export-bundle-${tag}`,
      price: '1990.00',
      status: 'published',
    });
    await db.insert(enrollments).values([
      { id: activeEnrollId, userId: activeUserId, courseId, revokedAt: null },
      { id: revokedEnrollId, userId: revokedUserId, courseId, revokedAt: new Date() },
    ]);
    await db.insert(payments).values({
      id: paymentId,
      userId: activeUserId,
      bundleId,
      amount: '1990.00',
      status: 'completed',
      method: 'stripe',
      createdAt: new Date(),
    });

    const coursesRes = await exportReportsGet(
      new Request('http://localhost/api/admin/reports/export?type=courses'),
    );
    expect(coursesRes.status).toBe(200);
    const coursesCsv = await coursesRes.text();
    const courseLine = coursesCsv.split('\n').find((line) => line.startsWith(`${courseId},`));
    expect(courseLine).toBeTruthy();
    // Enrollment count must be 1 (active only), not 2 (revoked excluded).
    expect(courseLine).toMatch(new RegExp(`^${courseId},Export Course ${tag},990\\.00,published,[^,]+,1,0$`));

    const paymentsRes = await exportReportsGet(
      new Request('http://localhost/api/admin/reports/export?type=payments&period=1'),
    );
    expect(paymentsRes.status).toBe(200);
    const paymentsCsv = await paymentsRes.text();
    const paymentLine = paymentsCsv.split('\n').find((line) => line.startsWith(`${paymentId},`));
    expect(paymentLine).toBeTruthy();
    expect(paymentLine).toContain(`,Export Bundle ${tag}`);
  });
});
