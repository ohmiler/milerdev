import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  auditLogs,
  authSessions,
  bundleCourses,
  bundles,
  courses,
  courseTags,
  enrollments,
  payments,
  tags,
  users,
} from '@/lib/db/schema';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock('@/lib/auditLog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auditLog')>()),
  logAudit: vi.fn().mockResolvedValue(undefined),
  getAuditContext: vi.fn().mockResolvedValue({ ipAddress: '203.0.113.20', userAgent: 'AtomicityTest/1.0' }),
}));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/notifications/email', () => ({
  sendEnrollmentEmail: vi.fn().mockResolvedValue(undefined),
  sendPaymentConfirmation: vi.fn().mockResolvedValue(undefined),
}));

let db: typeof import('@/lib/db').db;
let paymentRoute: typeof import('@/app/api/admin/payments/[id]/route');
let reconciliationRoute: typeof import('@/app/api/admin/reconciliation/route');
let adminCourseRoute: typeof import('@/app/api/admin/courses/[id]/route');
let createBundleWithIntegrity: typeof import('@/lib/commerce/bundle-mutation').createBundleWithIntegrity;
let updateBundleWithIntegrity: typeof import('@/lib/commerce/bundle-mutation').updateBundleWithIntegrity;
let userLifecycleService: typeof import('@/lib/users/lifecycle').userLifecycleService;

const suffix = randomBytes(6).toString('hex');
let counter = 0;
const id = (kind: string) => `da-${suffix}-${kind}-${counter++}`;

const created = {
  users: [] as string[],
  courses: [] as string[],
  bundles: [] as string[],
  payments: [] as string[],
  tags: [] as string[],
};
let primaryAdminId = '';

async function seedUser(role: 'student' | 'instructor' | 'admin' = 'student') {
  const userId = id(role === 'admin' ? 'adm' : 'usr');
  await db.insert(users).values({
    id: userId,
    email: `${userId}@example.test`,
    name: `User ${userId}`,
    role,
  });
  created.users.push(userId);
  return userId;
}

async function seedSession(userId: string) {
  const sessionId = id('ses');
  await db.insert(authSessions).values({
    id: sessionId,
    token: `tok-${sessionId}`,
    userId,
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  return sessionId;
}

async function seedCourse(status: 'draft' | 'published' | 'archived' = 'published') {
  const courseId = id('crs');
  await db.insert(courses).values({
    id: courseId,
    title: `Course ${courseId}`,
    slug: `slug-${courseId}`,
    price: '990.00',
    status,
  });
  created.courses.push(courseId);
  return courseId;
}

async function seedTag() {
  const tagId = id('tag');
  await db.insert(tags).values({
    id: tagId,
    name: `Tag ${tagId}`,
    slug: `tag-${tagId}`,
  });
  created.tags.push(tagId);
  return tagId;
}

async function seedPayment(opts: {
  userId: string;
  courseId: string;
  method?: 'promptpay' | 'stripe' | 'bank_transfer';
  status: 'pending' | 'verifying' | 'completed' | 'failed' | 'refunded';
}) {
  const paymentId = id('pay');
  await db.insert(payments).values({
    id: paymentId,
    userId: opts.userId,
    courseId: opts.courseId,
    bundleId: null,
    amount: '990.00',
    currency: 'THB',
    method: opts.method ?? 'promptpay',
    status: opts.status,
  });
  created.payments.push(paymentId);
  return paymentId;
}

beforeAll(async () => {
  const { assertIsolatedIntegrationDb } = await import('./db-guard');
  assertIsolatedIntegrationDb();
  ({ db } = await import('@/lib/db'));
  paymentRoute = await import('@/app/api/admin/payments/[id]/route');
  reconciliationRoute = await import('@/app/api/admin/reconciliation/route');
  adminCourseRoute = await import('@/app/api/admin/courses/[id]/route');
  ({ createBundleWithIntegrity, updateBundleWithIntegrity } = await import('@/lib/commerce/bundle-mutation'));
  ({ userLifecycleService } = await import('@/lib/users/lifecycle'));
  await db.run(sql`SELECT 1`);

  primaryAdminId = await seedUser('admin');
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: primaryAdminId, role: 'admin' } });
});

afterAll(async () => {
  if (!db) return;
  const entityIds = [...created.payments, ...created.bundles, ...created.courses, ...created.users];
  if (entityIds.length > 0) {
    for (let i = 0; i < entityIds.length; i += 50) {
      await db.delete(auditLogs).where(inArray(auditLogs.entityId, entityIds.slice(i, i + 50)));
    }
  }
  if (created.users.length > 0) {
    for (let i = 0; i < created.users.length; i += 50) {
      const slice = created.users.slice(i, i + 50);
      await db.delete(auditLogs).where(inArray(auditLogs.userId, slice));
      await db.delete(authSessions).where(inArray(authSessions.userId, slice));
      await db.delete(enrollments).where(inArray(enrollments.userId, slice));
    }
  }
  if (created.payments.length > 0) {
    for (let i = 0; i < created.payments.length; i += 50) {
      await db.delete(payments).where(inArray(payments.id, created.payments.slice(i, i + 50)));
    }
  }
  if (created.bundles.length > 0) {
    for (let i = 0; i < created.bundles.length; i += 50) {
      const slice = created.bundles.slice(i, i + 50);
      await db.delete(bundleCourses).where(inArray(bundleCourses.bundleId, slice));
      await db.delete(bundles).where(inArray(bundles.id, slice));
    }
  }
  if (created.courses.length > 0) {
    for (let i = 0; i < created.courses.length; i += 50) {
      const slice = created.courses.slice(i, i + 50);
      await db.delete(courseTags).where(inArray(courseTags.courseId, slice));
      await db.delete(courses).where(inArray(courses.id, slice));
    }
  }
  if (created.tags.length > 0) {
    for (let i = 0; i < created.tags.length; i += 50) {
      await db.delete(tags).where(inArray(tags.id, created.tags.slice(i, i + 50)));
    }
  }
  if (created.users.length > 0) {
    for (let i = 0; i < created.users.length; i += 50) {
      await db.delete(users).where(inArray(users.id, created.users.slice(i, i + 50)));
    }
  }
});

describe('D1 batch atomicity on real SQLite', () => {
  it('handles concurrent overlapping admin refunds cleanly with zero orphaned enrollment', async () => {
    const studentId = await seedUser('student');
    const courseId = await seedCourse('published');
    const paymentA = await seedPayment({ userId: studentId, courseId, status: 'completed' });
    const paymentB = await seedPayment({ userId: studentId, courseId, status: 'completed' });
    await db.insert(enrollments).values({ userId: studentId, courseId });

    const callRefund = (paymentId: string) =>
      paymentRoute.PUT(
        new Request(`http://localhost/api/admin/payments/${paymentId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'refunded', reason: 'dual refund test' }),
        }),
        { params: Promise.resolve({ id: paymentId }) },
      );

    const [resA, resB] = await Promise.all([callRefund(paymentA), callRefund(paymentB)]);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    const remaining = await db
      .select()
      .from(enrollments)
      .where(and(eq(enrollments.userId, studentId), eq(enrollments.courseId, courseId)));
    expect(remaining).toHaveLength(0);
  });

  it('rejects duplicate concurrent admin refunds on the same payment without duplicate audit rows', async () => {
    const studentId = await seedUser('student');
    const courseId = await seedCourse('published');
    const paymentId = await seedPayment({ userId: studentId, courseId, status: 'completed' });
    await db.insert(enrollments).values({ userId: studentId, courseId });

    const callRefund = () =>
      paymentRoute.PUT(
        new Request(`http://localhost/api/admin/payments/${paymentId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'refunded', reason: 'concurrent refund race' }),
        }),
        { params: Promise.resolve({ id: paymentId }) },
      );

    const responses = await Promise.all([callRefund(), callRefund()]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);

    const audits = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, 'payment'), eq(auditLogs.entityId, paymentId)));
    expect(audits).toHaveLength(1);
    expect(audits[0].newValue).toContain('status: refunded;');
  });

  it('rolls back bulk reconciliation completely when any selected payment is not verifying', async () => {
    const studentId = await seedUser('student');
    const courseId = await seedCourse('published');
    const p1 = await seedPayment({ userId: studentId, courseId, status: 'verifying' });
    const p2 = await seedPayment({ userId: studentId, courseId, status: 'verifying' });
    const p3 = await seedPayment({ userId: studentId, courseId, status: 'completed' });

    const response = await reconciliationRoute.POST(
      new Request('http://localhost/api/admin/reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'mark_failed',
          paymentIds: [p1, p2, p3],
          reason: 'partial conflict must not partially commit',
        }),
      }),
    );

    expect(response.status).toBe(409);

    const rows = await db
      .select({ id: payments.id, status: payments.status })
      .from(payments)
      .where(inArray(payments.id, [p1, p2, p3]))
      .orderBy(asc(payments.id));
    expect(rows.find((r) => r.id === p1)?.status).toBe('verifying');
    expect(rows.find((r) => r.id === p2)?.status).toBe('verifying');
    expect(rows.find((r) => r.id === p3)?.status).toBe('completed');

    const audits = await db
      .select()
      .from(auditLogs)
      .where(inArray(auditLogs.entityId, [p1, p2, p3]));
    expect(audits).toHaveLength(0);
  });

  it('marks 50 verifying payments failed atomically in one batch and blocks concurrent duplicate bulk calls', async () => {
    const studentId = await seedUser('student');
    const courseId = await seedCourse('published');
    const ids: string[] = [];
    for (let i = 0; i < 50; i++) {
      ids.push(await seedPayment({ userId: studentId, courseId, status: 'verifying' }));
    }

    const runBulk = () =>
      reconciliationRoute.POST(
        new Request('http://localhost/api/admin/reconciliation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'mark_failed',
            paymentIds: ids,
            reason: '50-item atomic reconciliation batch',
          }),
        }),
      );

    const [r1, r2] = await Promise.all([runBulk(), runBulk()]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);

    const updatedRows = await db
      .select({ status: payments.status })
      .from(payments)
      .where(inArray(payments.id, ids));
    expect(updatedRows).toHaveLength(50);
    expect(updatedRows.every((row) => row.status === 'failed')).toBe(true);

    const audits = await db
      .select({ entityId: auditLogs.entityId })
      .from(auditLogs)
      .where(inArray(auditLogs.entityId, ids));
    expect(audits).toHaveLength(50);
  });

  it('creates and updates bundles with 28 courses atomically and rolls back cleanly on unique slug conflict', async () => {
    const courseIds: string[] = [];
    for (let i = 0; i < 28; i++) {
      courseIds.push(await seedCourse('published'));
    }
    const bundleA = id('bnd');
    const bundleB = id('bnd');
    created.bundles.push(bundleA, bundleB);

    await createBundleWithIntegrity({
      actorId: primaryAdminId,
      bundleId: bundleA,
      input: {
        title: 'Bundle A',
        slug: `slug-${bundleA}`,
        description: null,
        thumbnailUrl: null,
        price: '4990.00',
        status: 'published',
        courseIds: courseIds.slice(0, 2),
      },
      auditContext: { ipAddress: null, userAgent: null },
    });
    await createBundleWithIntegrity({
      actorId: primaryAdminId,
      bundleId: bundleB,
      input: {
        title: 'Bundle B',
        slug: `slug-${bundleB}`,
        description: null,
        thumbnailUrl: null,
        price: '5990.00',
        status: 'published',
        courseIds: courseIds.slice(0, 2),
      },
      auditContext: { ipAddress: null, userAgent: null },
    });

    // Updating Bundle A with Bundle B's slug must fail atomically without wiping Bundle A's courses.
    await expect(updateBundleWithIntegrity({
      actorId: primaryAdminId,
      bundleId: bundleA,
      input: {
        title: 'Bundle A Collision',
        slug: `slug-${bundleB}`,
        description: null,
        thumbnailUrl: null,
        price: '4990.00',
        status: 'published',
        courseIds: courseIds.slice(2, 5),
      },
      auditContext: { ipAddress: null, userAgent: null },
    })).rejects.toThrow();

    const membershipsAfterConflict = await db
      .select({ courseId: bundleCourses.courseId, orderIndex: bundleCourses.orderIndex })
      .from(bundleCourses)
      .where(eq(bundleCourses.bundleId, bundleA))
      .orderBy(asc(bundleCourses.orderIndex));
    expect(membershipsAfterConflict.map((m) => m.courseId)).toEqual(courseIds.slice(0, 2));

    // Updating Bundle A with 28 courses preserves exact display order (0..27).
    const reversed28 = [...courseIds].reverse();
    await updateBundleWithIntegrity({
      actorId: primaryAdminId,
      bundleId: bundleA,
      input: {
        title: 'Bundle A 28 Courses',
        slug: `slug-${bundleA}`,
        description: null,
        thumbnailUrl: null,
        price: '9990.00',
        status: 'published',
        courseIds: reversed28,
      },
      auditContext: { ipAddress: null, userAgent: null },
    });

    const membershipsAfter28 = await db
      .select({ courseId: bundleCourses.courseId, orderIndex: bundleCourses.orderIndex })
      .from(bundleCourses)
      .where(eq(bundleCourses.bundleId, bundleA))
      .orderBy(asc(bundleCourses.orderIndex));
    expect(membershipsAfter28).toHaveLength(28);
    expect(membershipsAfter28.map((m) => m.courseId)).toEqual(reversed28);
    expect(membershipsAfter28.map((m) => m.orderIndex)).toEqual(Array.from({ length: 28 }, (_, i) => i));
  });

  it('rolls back course tag replacement atomically on FK failure and supports 36 tags without hitting parameter limits', async () => {
    const courseId = await seedCourse('draft');
    const tagIds: string[] = [];
    for (let i = 0; i < 36; i++) {
      tagIds.push(await seedTag());
    }

    // Seed initial 2 tags
    const initialRes = await adminCourseRoute.PUT(
      new Request(`http://localhost/api/admin/courses/${courseId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Initial Title', tagIds: tagIds.slice(0, 2) }),
      }),
      { params: Promise.resolve({ id: courseId }) },
    );
    expect(initialRes.status).toBe(200);

    // Attempt update with a nonexistent tagId: must fail and roll back both course title and tag wipe.
    const failedRes = await adminCourseRoute.PUT(
      new Request(`http://localhost/api/admin/courses/${courseId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Should Roll Back', tagIds: [tagIds[2], 'nonexistent-tag-id'] }),
      }),
      { params: Promise.resolve({ id: courseId }) },
    );
    expect(failedRes.status).toBe(500);

    const [courseAfterFail] = await db.select({ title: courses.title }).from(courses).where(eq(courses.id, courseId));
    expect(courseAfterFail.title).toBe('Initial Title');
    const tagsAfterFail = await db
      .select({ tagId: courseTags.tagId })
      .from(courseTags)
      .where(eq(courseTags.courseId, courseId));
    expect(tagsAfterFail.map((t) => t.tagId).sort()).toEqual(tagIds.slice(0, 2).sort());

    // Update with all 36 tags (exceeds D1 100-param ceiling if batched as one multi-row INSERT).
    const res36 = await adminCourseRoute.PUT(
      new Request(`http://localhost/api/admin/courses/${courseId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Updated With 36 Tags', tagIds: [...tagIds, tagIds[0]] }),
      }),
      { params: Promise.resolve({ id: courseId }) },
    );
    expect(res36.status).toBe(200);
    const tagsAfter36 = await db
      .select({ tagId: courseTags.tagId })
      .from(courseTags)
      .where(eq(courseTags.courseId, courseId));
    expect(tagsAfter36).toHaveLength(36);
  });

  it('prevents last-active-admin lockout under concurrent cross-deactivation and cross-demotion races and revokes sessions atomically', async () => {
    // Temporarily ensure only our 2 test admins are active by checking remaining active admins in DB
    // and cleaning up any extra active admins only if none exist; instead, deactivate primaryAdminId during this subtest!
    const adminA = await seedUser('admin');
    const adminB = await seedUser('admin');
    await seedSession(adminA);
    await seedSession(adminB);

    // Collect any pre-existing active admins in the shared E2E DB and temporarily demote/deactivate none —
    // wait: if other active admins exist in the E2E DB (e.g., seeded e2e admin), include them as removed or test actor authority directly.
    const otherActiveAdmins = await db
      .select({ id: users.id, sessionVersion: users.sessionVersion })
      .from(users)
      .where(and(
        eq(users.role, 'admin'),
        sql`${users.deactivatedAt} IS NULL`,
        sql`${users.id} NOT IN (${adminA}, ${adminB})`,
      ));
    const otherAdminIds = otherActiveAdmins.map((row) => row.id);

    // Cross-deactivation: adminA tries to deactivate [adminB, ...others] while adminB tries to deactivate [adminA, ...others].
    const deactResults = await Promise.allSettled([
      userLifecycleService.setLifecycle({
        actorId: adminA,
        targetIds: [adminB, ...otherAdminIds],
        action: 'deactivate',
        auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
      }),
      userLifecycleService.setLifecycle({
        actorId: adminB,
        targetIds: [adminA, ...otherAdminIds],
        action: 'deactivate',
        auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
      }),
    ]);

    try {
      expect(deactResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(deactResults.filter((r) => r.status === 'rejected')).toHaveLength(1);

      const remainingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), sql`${users.deactivatedAt} IS NULL`));
      expect(remainingAdmins).toHaveLength(1);

      const survivorId = remainingAdmins[0].id;
      const deactivatedId = survivorId === adminA ? adminB : adminA;
      expect([adminA, adminB]).toContain(survivorId);

      // Survivor kept their session; deactivated admin lost theirs.
      const survivorSessions = await db.select().from(authSessions).where(eq(authSessions.userId, survivorId));
      const deactivatedSessions = await db.select().from(authSessions).where(eq(authSessions.userId, deactivatedId));
      expect(survivorSessions).toHaveLength(1);
      expect(deactivatedSessions).toHaveLength(0);

      // Reactivate both + any pre-existing admins before testing cross-demotion!
      await userLifecycleService.setLifecycle({
        actorId: survivorId,
        targetIds: [deactivatedId, ...otherAdminIds],
        action: 'reactivate',
        auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
      });
      await seedSession(deactivatedId);

      const demoteResults = await Promise.allSettled([
        userLifecycleService.updateRoles({
          actorId: adminA,
          targetIds: [adminB, ...otherAdminIds],
          role: 'student',
          auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
        }),
        userLifecycleService.updateRoles({
          actorId: adminB,
          targetIds: [adminA, ...otherAdminIds],
          role: 'student',
          auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
        }),
      ]);

      expect(demoteResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(demoteResults.filter((r) => r.status === 'rejected')).toHaveLength(1);

      const remainingAfterDemote = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), sql`${users.deactivatedAt} IS NULL`));
      expect(remainingAfterDemote).toHaveLength(1);
    } finally {
      // Always restore any pre-existing active admins so other integration tests see unchanged DB state.
      for (const prev of otherActiveAdmins) {
        await db
          .update(users)
          .set({ role: 'admin', deactivatedAt: null, sessionVersion: prev.sessionVersion })
          .where(eq(users.id, prev.id));
      }
    }
  });

  it('aborts an entire bulk user batch atomically when one target races with another mutation', async () => {
    const u1 = await seedUser('student');
    const u2 = await seedUser('student');
    await seedSession(u1);
    await seedSession(u2);

    const raceResults = await Promise.allSettled([
      userLifecycleService.setLifecycle({
        actorId: primaryAdminId,
        targetIds: [u1, u2],
        action: 'deactivate',
        auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
      }),
      userLifecycleService.updateRoles({
        actorId: primaryAdminId,
        targetIds: [u2],
        role: 'instructor',
        auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
      }),
    ]);

    expect(raceResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(raceResults.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const [row1, row2] = await db
      .select({ id: users.id, role: users.role, deactivatedAt: users.deactivatedAt })
      .from(users)
      .where(inArray(users.id, [u1, u2]))
      .orderBy(asc(users.id));
    const user1 = row1.id === u1 ? row1 : row2;
    const user2 = row1.id === u2 ? row1 : row2;

    if (user2.role === 'instructor') {
      // Role change won: bulk deactivation must have updated NEITHER u1 nor u2 and kept u1's session.
      expect(user1.deactivatedAt).toBeNull();
      expect(user2.deactivatedAt).toBeNull();
      expect(await db.select().from(authSessions).where(eq(authSessions.userId, u1))).toHaveLength(1);
      expect(await db.select().from(authSessions).where(eq(authSessions.userId, u2))).toHaveLength(0);
    } else {
      // Bulk deactivation won: both deactivated, role unchanged, both sessions revoked.
      expect(user1.deactivatedAt).not.toBeNull();
      expect(user2.deactivatedAt).not.toBeNull();
      expect(user2.role).toBe('student');
      expect(await db.select().from(authSessions).where(inArray(authSessions.userId, [u1, u2]))).toHaveLength(0);
    }
  });

  it('handles 100-user bulk lifecycle update atomically and preserves sessions on name-only updateUser', async () => {
    const bulkStudents: string[] = [];
    for (let i = 0; i < 100; i++) {
      bulkStudents.push(await seedUser('student'));
    }
    await seedSession(bulkStudents[0]);
    await seedSession(bulkStudents[99]);

    // Name-only updateUser must NOT delete auth_sessions or bump sessionVersion.
    const nameResult = await userLifecycleService.updateUser({
      actorId: primaryAdminId,
      targetId: bulkStudents[0],
      name: 'Renamed Only',
      auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
    });
    expect(nameResult.changedCount).toBe(1);
    const [renamedRow] = await db
      .select({ name: users.name, sessionVersion: users.sessionVersion })
      .from(users)
      .where(eq(users.id, bulkStudents[0]));
    expect(renamedRow).toEqual({ name: 'Renamed Only', sessionVersion: 0 });
    expect(await db.select().from(authSessions).where(eq(authSessions.userId, bulkStudents[0]))).toHaveLength(1);

    // 100-user bulk deactivate executes cleanly with json_each (well below D1's 100-param limit).
    const bulkRes = await userLifecycleService.setLifecycle({
      actorId: primaryAdminId,
      targetIds: bulkStudents,
      action: 'deactivate',
      auditContext: { ipAddress: null, userAgent: 'AtomicityTest/1.0' },
    });
    expect(bulkRes.changedCount).toBe(100);

    const remainingSessions = await db
      .select()
      .from(authSessions)
      .where(or(eq(authSessions.userId, bulkStudents[0]), eq(authSessions.userId, bulkStudents[99])));
    expect(remainingSessions).toHaveLength(0);

    const bulkAudits = await db
      .select({ entityId: auditLogs.entityId })
      .from(auditLogs)
      .where(and(
        eq(auditLogs.entityType, 'user'),
        eq(auditLogs.newValue, 'lifecycle:inactive'),
        sql`${auditLogs.entityId} IN (SELECT value FROM json_each(${JSON.stringify(bulkStudents)}))`,
      ));
    expect(bulkAudits).toHaveLength(100);
  });
});
