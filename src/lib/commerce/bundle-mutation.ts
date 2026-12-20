import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { createAuditLogValues, type AuditContext } from '@/lib/auditLog';
import { requirePublishedBundleCourses } from '@/lib/commerce/bundle-commerce';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import {
  auditLogs,
  bundleCourses,
  bundles,
  courses,
  users,
} from '@/lib/db/schema';

export type BundleStatus = 'draft' | 'published' | 'archived';

export type BundleMutationInput = {
  title: string;
  slug: string;
  description: string | null;
  thumbnailUrl: string | null;
  price: string;
  status: BundleStatus;
  courseIds: string[];
};

export type BundleMutationErrorCode =
  | 'ACTOR_FORBIDDEN'
  | 'BUNDLE_NOT_FOUND'
  | 'BUNDLE_COURSES_INVALID'
  | 'BUNDLE_CHILD_NOT_PUBLISHED';

export class BundleMutationError extends Error {
  constructor(
    readonly code: BundleMutationErrorCode,
    readonly status: 403 | 404 | 409,
    readonly blockingCourseIds: string[] = [],
  ) {
    super(code);
    this.name = 'BundleMutationError';
  }
}

type BatchStatement = Parameters<typeof db.batch>[0][number];

let lastBatchTimestampMs = 0;

function nextMonotonicMs(): number {
  const now = Date.now();
  if (now <= lastBatchTimestampMs && lastBatchTimestampMs - now < 1000) {
    lastBatchTimestampMs += 1;
  } else {
    lastBatchTimestampMs = now;
  }
  return lastBatchTimestampMs;
}

async function assertActiveAdmin(actorId: string): Promise<void> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(
      eq(users.id, actorId),
      eq(users.role, 'admin'),
      isNull(users.deactivatedAt),
    ));
  if (rows.length !== 1) throw new BundleMutationError('ACTOR_FORBIDDEN', 403);
}

function uniqueOrderedCourseIds(courseIds: string[]): string[] {
  return [...new Set(courseIds)];
}

function normalizeCourseIds(courseIds: string[]): string[] {
  return uniqueOrderedCourseIds(courseIds).sort();
}

async function assertSelectedCourses(
  selectedIds: string[],
  requirePublished: boolean,
): Promise<void> {
  if (selectedIds.length < 2) {
    throw new BundleMutationError('BUNDLE_COURSES_INVALID', 409);
  }

  const selectedIdsJson = JSON.stringify(selectedIds);
  const rows = await db
    .select({ id: courses.id, status: courses.status })
    .from(courses)
    .where(sql`${courses.id} IN (SELECT value FROM json_each(${selectedIdsJson}))`)
    .orderBy(asc(courses.id));

  if (rows.length !== selectedIds.length) {
    throw new BundleMutationError('BUNDLE_COURSES_INVALID', 409);
  }
  if (requirePublished) {
    try {
      requirePublishedBundleCourses(rows);
    } catch (error) {
      if (error instanceof Error && 'blockingCourseIds' in error) {
        throw new BundleMutationError(
          'BUNDLE_CHILD_NOT_PUBLISHED',
          409,
          (error as { blockingCourseIds: string[] }).blockingCourseIds,
        );
      }
      throw error;
    }
  }
}

function activeAdminGuardSql(actorId: string) {
  return sql`EXISTS (
    SELECT 1 FROM ${users}
    WHERE ${users.id} = ${actorId}
      AND ${users.role} = 'admin'
      AND ${users.deactivatedAt} IS NULL
  )`;
}

function allCoursesPublishedGuardSql(lockOrderJson: string, expectedCount: number) {
  return sql`(
    SELECT COUNT(*) FROM ${courses}
    WHERE ${courses.id} IN (SELECT value FROM json_each(${lockOrderJson}))
      AND ${courses.status} = 'published'
  ) = ${expectedCount}`;
}

function bundleValues(input: BundleMutationInput) {
  return {
    title: input.title,
    slug: input.slug,
    description: input.description,
    thumbnailUrl: input.thumbnailUrl,
    price: input.price,
    status: input.status,
  };
}

export async function createBundleWithIntegrity({
  actorId,
  bundleId,
  input,
  auditContext,
}: {
  actorId: string;
  bundleId: string;
  input: BundleMutationInput;
  auditContext: AuditContext;
}) {
  const courseIds = uniqueOrderedCourseIds(input.courseIds);
  const lockOrder = normalizeCourseIds(courseIds);
  const lockOrderJson = JSON.stringify(lockOrder);

  await assertActiveAdmin(actorId);
  await assertSelectedCourses(lockOrder, true);

  const nowMs = nextMonotonicMs();
  const auditValues = createAuditLogValues({
    userId: actorId,
    action: 'create',
    entityType: 'bundle',
    entityId: bundleId,
    newValue: `lifecycle:${input.status}`,
  }, auditContext);

  const batchStatements: [BatchStatement, ...BatchStatement[]] = [
    // Column order matches `bundles` in src/lib/db/schema.ts:
    // id, title, slug, description, thumbnail_url, price, status, created_at, updated_at.
    db.insert(bundles).select(sql`
      SELECT
        ${bundleId},
        ${input.title},
        ${input.slug},
        ${input.description},
        ${input.thumbnailUrl},
        ${input.price},
        ${input.status},
        ${nowMs},
        ${nowMs}
      FROM (SELECT 1)
      WHERE ${activeAdminGuardSql(actorId)}
        AND ${allCoursesPublishedGuardSql(lockOrderJson, lockOrder.length)}
    `),
    // Insert memberships one statement per course inside the atomic D1 batch to preserve
    // display order and avoid D1's 100-bound-parameter statement ceiling.
    // Column order matches `bundleCourses` in src/lib/db/schema.ts:
    // id, bundle_id, course_id, order_index.
    ...courseIds.map((courseId, orderIndex) =>
      db.insert(bundleCourses).select(sql`
        SELECT
          ${crypto.randomUUID()},
          ${bundleId},
          ${courseId},
          ${orderIndex}
        FROM ${bundles}
        WHERE ${bundles.id} = ${bundleId}
          AND ${bundles.updatedAt} = ${nowMs}
      `),
    ),
    // Column order matches `auditLogs` in src/lib/db/schema.ts:
    // id, user_id, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent, created_at.
    db.insert(auditLogs).select(sql`
      SELECT
        ${auditValues.id},
        ${auditValues.userId},
        ${auditValues.action},
        ${auditValues.entityType},
        ${auditValues.entityId},
        ${auditValues.oldValue},
        ${auditValues.newValue},
        ${auditValues.ipAddress},
        ${auditValues.userAgent},
        ${nowMs}
      FROM ${bundles}
      WHERE ${bundles.id} = ${bundleId}
        AND ${bundles.updatedAt} = ${nowMs}
    `),
  ];

  const batchResults = await db.batch(batchStatements);
  if (getAffectedRows(batchResults[0]) !== 1) {
    await assertActiveAdmin(actorId);
    await assertSelectedCourses(lockOrder, true);
    throw new BundleMutationError('BUNDLE_COURSES_INVALID', 409);
  }

  return { bundleId };
}

export async function updateBundleWithIntegrity({
  actorId,
  bundleId,
  input,
  auditContext,
}: {
  actorId: string;
  bundleId: string;
  input: BundleMutationInput;
  auditContext: AuditContext;
}) {
  const courseIds = uniqueOrderedCourseIds(input.courseIds);
  const lockOrder = normalizeCourseIds(courseIds);
  const lockOrderJson = JSON.stringify(lockOrder);

  await assertActiveAdmin(actorId);
  await assertSelectedCourses(lockOrder, true);

  const [existing] = await db
    .select({ id: bundles.id, status: bundles.status })
    .from(bundles)
    .where(eq(bundles.id, bundleId));
  if (!existing) throw new BundleMutationError('BUNDLE_NOT_FOUND', 404);

  const nowMs = nextMonotonicMs();
  const now = new Date(nowMs);
  const auditValues = createAuditLogValues({
    userId: actorId,
    action: 'update',
    entityType: 'bundle',
    entityId: bundleId,
    oldValue: `lifecycle:${existing.status}`,
    newValue: `lifecycle:${input.status}`,
  }, auditContext);

  const noConcurrentAuditAtNowSql = sql`NOT EXISTS (
    SELECT 1 FROM ${auditLogs}
    WHERE ${auditLogs.entityType} = 'bundle'
      AND ${auditLogs.entityId} = ${bundleId}
      AND ${auditLogs.action} = 'update'
      AND ${auditLogs.createdAt} = ${nowMs}
  )`;
  const bundleUpdatedGuardSql = sql`EXISTS (
    SELECT 1 FROM ${bundles}
    WHERE ${bundles.id} = ${bundleId}
      AND ${bundles.status} = ${input.status}
      AND ${bundles.updatedAt} = ${nowMs}
  )`;

  const batchStatements: [BatchStatement, ...BatchStatement[]] = [
    db
      .update(bundles)
      .set({ ...bundleValues(input), updatedAt: now })
      .where(and(
        eq(bundles.id, bundleId),
        eq(bundles.status, existing.status),
        activeAdminGuardSql(actorId),
        allCoursesPublishedGuardSql(lockOrderJson, lockOrder.length),
      )),
    db.delete(bundleCourses).where(and(
      eq(bundleCourses.bundleId, bundleId),
      bundleUpdatedGuardSql,
      noConcurrentAuditAtNowSql,
    )),
    // Column order matches `bundleCourses` in src/lib/db/schema.ts:
    // id, bundle_id, course_id, order_index.
    ...courseIds.map((courseId, orderIndex) =>
      db.insert(bundleCourses).select(sql`
        SELECT
          ${crypto.randomUUID()},
          ${bundleId},
          ${courseId},
          ${orderIndex}
        FROM ${bundles}
        WHERE ${bundles.id} = ${bundleId}
          AND ${bundles.status} = ${input.status}
          AND ${bundles.updatedAt} = ${nowMs}
          AND ${noConcurrentAuditAtNowSql}
      `),
    ),
    // Column order matches `auditLogs` in src/lib/db/schema.ts:
    // id, user_id, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent, created_at.
    db.insert(auditLogs).select(sql`
      SELECT
        ${auditValues.id},
        ${auditValues.userId},
        ${auditValues.action},
        ${auditValues.entityType},
        ${auditValues.entityId},
        ${auditValues.oldValue},
        ${auditValues.newValue},
        ${auditValues.ipAddress},
        ${auditValues.userAgent},
        ${nowMs}
      FROM ${bundles}
      WHERE ${bundles.id} = ${bundleId}
        AND ${bundles.status} = ${input.status}
        AND ${bundles.updatedAt} = ${nowMs}
        AND ${noConcurrentAuditAtNowSql}
    `),
  ];

  const batchResults = await db.batch(batchStatements);
  if (getAffectedRows(batchResults[0]) !== 1) {
    await assertActiveAdmin(actorId);
    await assertSelectedCourses(lockOrder, true);
    const [reread] = await db
      .select({ id: bundles.id })
      .from(bundles)
      .where(eq(bundles.id, bundleId));
    if (!reread) throw new BundleMutationError('BUNDLE_NOT_FOUND', 404);
    throw new BundleMutationError('BUNDLE_COURSES_INVALID', 409);
  }

  return { bundleId };
}
