import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import {
    createAuditLogValues,
    type AuditContext,
    type AuditLogParams,
} from '@/lib/auditLog';
import { db } from '@/lib/db';
import { getAffectedRowsOrZero as getAffectedRows } from '@/lib/db/compat';
import { auditLogs, authSessions, users } from '@/lib/db/schema';

export type UserRole = 'student' | 'instructor' | 'admin';
export type LifecycleAction = 'deactivate' | 'reactivate';

export type LifecycleUserRecord = {
    id: string;
    name: string | null;
    role: UserRole;
    deactivatedAt: Date | null;
    sessionVersion: number;
    resetToken: string | null;
    resetExpires: Date | null;
};

export type UserMutationExpectation = {
    role?: UserRole;
    deactivatedAt?: Date | null;
};

export type UserMutationPatch = {
    name?: string;
    role?: UserRole;
    deactivatedAt?: Date | null;
    incrementSessionVersion?: boolean;
    clearResetCredentials?: boolean;
};

export type LifecycleAuditEntry = AuditLogParams & { context: AuditContext };

export interface UserLifecycleTransaction {
    lockActiveAdmins(): Promise<LifecycleUserRecord[]>;
    lockUsers(ids: string[]): Promise<LifecycleUserRecord[]>;
    updateUser(
        id: string,
        expected: UserMutationExpectation,
        patch: UserMutationPatch,
    ): Promise<number>;
    insertAudit(entry: LifecycleAuditEntry): Promise<void>;
}

export interface UserLifecycleStore {
    transaction<T>(work: (tx: UserLifecycleTransaction) => Promise<T>): Promise<T>;
}

type LifecycleErrorCode =
    | 'INVALID_TARGETS'
    | 'ACTOR_FORBIDDEN'
    | 'SELF_ACTION'
    | 'USER_NOT_FOUND'
    | 'LAST_ACTIVE_ADMIN'
    | 'STATE_CONFLICT';

export class UserLifecycleError extends Error {
    constructor(
        readonly code: LifecycleErrorCode,
        readonly status: 400 | 403 | 404 | 409,
    ) {
        super(code);
        this.name = 'UserLifecycleError';
    }
}

export type UserLifecycleMutationResult = {
    requestedCount: number;
    matchedCount: number;
    changedCount: number;
    skippedCount: number;
    users: UserLifecycleState[];
};

export type UserLifecycleState = {
    id: string;
    name: string | null;
    role: UserRole;
    lifecycleStatus: 'active' | 'inactive';
    deactivatedAt: Date | null;
};

function uniqueTargetIds(targetIds: string[]): string[] {
    const ids = [...new Set(targetIds)].sort();
    if (
        ids.length === 0
        || ids.length > 100
        || ids.some((id) => typeof id !== 'string' || id.length === 0 || id.length > 36)
    ) {
        throw new UserLifecycleError('INVALID_TARGETS', 400);
    }
    return ids;
}

function requireActiveAdmin(
    activeAdmins: LifecycleUserRecord[],
    actorId: string,
): void {
    if (!activeAdmins.some((admin) => admin.id === actorId)) {
        throw new UserLifecycleError('ACTOR_FORBIDDEN', 403);
    }
}

function requireAllTargets(
    targets: LifecycleUserRecord[],
    targetIds: string[],
): void {
    if (targets.length !== targetIds.length) {
        throw new UserLifecycleError('USER_NOT_FOUND', 404);
    }
}

function requireRemainingActiveAdmin(
    activeAdmins: LifecycleUserRecord[],
    removedAdminIds: Set<string>,
): void {
    const remaining = activeAdmins.filter((admin) => !removedAdminIds.has(admin.id));
    if (remaining.length === 0) {
        throw new UserLifecycleError('LAST_ACTIVE_ADMIN', 409);
    }
}

function requireAffectedRow(affectedRows: number): void {
    if (affectedRows !== 1) {
        throw new UserLifecycleError('STATE_CONFLICT', 409);
    }
}

function lifecycleState(
    user: LifecycleUserRecord,
    patch: Pick<UserMutationPatch, 'name' | 'role' | 'deactivatedAt'> = {},
): UserLifecycleState {
    const deactivatedAt = patch.deactivatedAt === undefined
        ? user.deactivatedAt
        : patch.deactivatedAt;
    return {
        id: user.id,
        name: patch.name === undefined ? user.name : patch.name,
        role: patch.role === undefined ? user.role : patch.role,
        lifecycleStatus: deactivatedAt === null ? 'active' : 'inactive',
        deactivatedAt,
    };
}

function result(
    requestedCount: number,
    changedCount: number,
    users: UserLifecycleState[],
): UserLifecycleMutationResult {
    return {
        requestedCount,
        matchedCount: requestedCount,
        changedCount,
        skippedCount: requestedCount - changedCount,
        users,
    };
}

export function createUserLifecycleService(store: UserLifecycleStore) {
    return {
        async setLifecycle({
            actorId,
            targetIds,
            action,
            auditContext,
        }: {
            actorId: string;
            targetIds: string[];
            action: LifecycleAction;
            auditContext: AuditContext;
        }): Promise<UserLifecycleMutationResult> {
            const ids = uniqueTargetIds(targetIds);

            return store.transaction(async (tx) => {
                const activeAdmins = await tx.lockActiveAdmins();
                requireActiveAdmin(activeAdmins, actorId);
                if (action === 'deactivate' && ids.includes(actorId)) {
                    throw new UserLifecycleError('SELF_ACTION', 400);
                }
                const targets = await tx.lockUsers(ids);
                requireAllTargets(targets, ids);

                const candidates = targets.filter((target) => (
                    action === 'deactivate'
                        ? target.deactivatedAt === null
                        : target.deactivatedAt !== null
                ));

                if (action === 'deactivate') {
                    requireRemainingActiveAdmin(
                        activeAdmins,
                        new Set(candidates
                            .filter((target) => target.role === 'admin')
                            .map((target) => target.id)),
                    );
                }

                const changedAt = new Date();
                for (const target of candidates) {
                    const patch: UserMutationPatch = action === 'deactivate'
                        ? {
                            deactivatedAt: changedAt,
                            incrementSessionVersion: true,
                            clearResetCredentials: true,
                        }
                        : {
                            deactivatedAt: null,
                            incrementSessionVersion: true,
                        };
                    const affectedRows = await tx.updateUser(
                        target.id,
                        { role: target.role, deactivatedAt: target.deactivatedAt },
                        patch,
                    );
                    requireAffectedRow(affectedRows);
                    await tx.insertAudit({
                        userId: actorId,
                        action: 'update',
                        entityType: 'user',
                        entityId: target.id,
                        oldValue: action === 'deactivate' ? 'lifecycle:active' : 'lifecycle:inactive',
                        newValue: action === 'deactivate' ? 'lifecycle:inactive' : 'lifecycle:active',
                        context: auditContext,
                    });
                }

                const candidateIds = new Set(candidates.map((target) => target.id));
                return result(
                    ids.length,
                    candidates.length,
                    targets.map((target) => lifecycleState(
                        target,
                        candidateIds.has(target.id)
                            ? { deactivatedAt: action === 'deactivate' ? changedAt : null }
                            : {},
                    )),
                );
            });
        },

        async updateRoles({
            actorId,
            targetIds,
            role,
            auditContext,
        }: {
            actorId: string;
            targetIds: string[];
            role: UserRole;
            auditContext: AuditContext;
        }): Promise<UserLifecycleMutationResult> {
            const ids = uniqueTargetIds(targetIds);

            return store.transaction(async (tx) => {
                const activeAdmins = await tx.lockActiveAdmins();
                requireActiveAdmin(activeAdmins, actorId);
                if (role !== 'admin' && ids.includes(actorId)) {
                    throw new UserLifecycleError('SELF_ACTION', 400);
                }
                const targets = await tx.lockUsers(ids);
                requireAllTargets(targets, ids);
                const candidates = targets.filter((target) => target.role !== role);

                if (role !== 'admin') {
                    requireRemainingActiveAdmin(
                        activeAdmins,
                        new Set(candidates
                            .filter((target) => target.role === 'admin' && target.deactivatedAt === null)
                            .map((target) => target.id)),
                    );
                }

                for (const target of candidates) {
                    const affectedRows = await tx.updateUser(
                        target.id,
                        { role: target.role, deactivatedAt: target.deactivatedAt },
                        {
                            role,
                            incrementSessionVersion: true,
                            clearResetCredentials: true,
                        },
                    );
                    requireAffectedRow(affectedRows);
                    await tx.insertAudit({
                        userId: actorId,
                        action: 'update',
                        entityType: 'user',
                        entityId: target.id,
                        oldValue: `role:${target.role}`,
                        newValue: `role:${role}`,
                        context: auditContext,
                    });
                }

                const candidateIds = new Set(candidates.map((target) => target.id));
                return result(
                    ids.length,
                    candidates.length,
                    targets.map((target) => lifecycleState(
                        target,
                        candidateIds.has(target.id) ? { role } : {},
                    )),
                );
            });
        },

        async updateUser({
            actorId,
            targetId,
            name,
            role,
            auditContext,
        }: {
            actorId: string;
            targetId: string;
            name?: string;
            role?: UserRole;
            auditContext: AuditContext;
        }): Promise<UserLifecycleMutationResult> {
            const [id] = uniqueTargetIds([targetId]);

            return store.transaction(async (tx) => {
                const activeAdmins = await tx.lockActiveAdmins();
                requireActiveAdmin(activeAdmins, actorId);
                if (role !== undefined && role !== 'admin' && id === actorId) {
                    throw new UserLifecycleError('SELF_ACTION', 400);
                }
                const targets = await tx.lockUsers([id]);
                requireAllTargets(targets, [id]);
                const target = targets[0];
                const roleChanged = role !== undefined && role !== target.role;
                const nameChanged = name !== undefined && name !== target.name;

                if (roleChanged && role !== 'admin' && target.role === 'admin' && target.deactivatedAt === null) {
                    requireRemainingActiveAdmin(activeAdmins, new Set([target.id]));
                }
                if (!roleChanged && !nameChanged) {
                    return result(1, 0, [lifecycleState(target)]);
                }

                const affectedRows = await tx.updateUser(
                    id,
                    { role: target.role, deactivatedAt: target.deactivatedAt },
                    {
                        ...(nameChanged ? { name } : {}),
                        ...(roleChanged
                            ? {
                                role,
                                incrementSessionVersion: true,
                                clearResetCredentials: true,
                            }
                            : {}),
                    },
                );
                requireAffectedRow(affectedRows);
                await tx.insertAudit({
                    userId: actorId,
                    action: 'update',
                    entityType: 'user',
                    entityId: id,
                    oldValue: roleChanged
                        ? `role:${target.role}${nameChanged ? ';name:redacted' : ''}`
                        : 'profile:name-redacted',
                    newValue: roleChanged
                        ? `role:${role}${nameChanged ? ';name:updated' : ''}`
                        : 'profile:name-updated',
                    context: auditContext,
                });
                return result(1, 1, [lifecycleState(target, {
                    ...(nameChanged ? { name } : {}),
                    ...(roleChanged ? { role } : {}),
                })]);
            });
        },
    };
}

type BatchStatement = Parameters<typeof db.batch>[0][number];

let lastLifecycleTimestampMs = 0;

function nextMonotonicMs(): number {
    const now = Date.now();
    if (now <= lastLifecycleTimestampMs && lastLifecycleTimestampMs - now < 1000) {
        lastLifecycleTimestampMs += 1;
    } else {
        lastLifecycleTimestampMs = now;
    }
    return lastLifecycleTimestampMs;
}

function selectLifecycleFields() {
    return {
        id: users.id,
        name: users.name,
        role: users.role,
        deactivatedAt: users.deactivatedAt,
        sessionVersion: users.sessionVersion,
        resetToken: users.resetToken,
        resetExpires: users.resetExpires,
    };
}

async function readActiveAdmins(): Promise<LifecycleUserRecord[]> {
    return db
        .select(selectLifecycleFields())
        .from(users)
        .where(and(eq(users.role, 'admin'), isNull(users.deactivatedAt)))
        .orderBy(asc(users.id));
}

async function readTargetsByIds(ids: string[]): Promise<LifecycleUserRecord[]> {
    const idsJson = JSON.stringify(ids);
    return db
        .select(selectLifecycleFields())
        .from(users)
        .where(sql`${users.id} IN (SELECT value FROM json_each(${idsJson}))`)
        .orderBy(asc(users.id));
}

async function executeD1UserBatch({
    actorId,
    ids,
    candidates,
    removedAdminIds,
    patch,
    auditEntries,
    auditContext,
    nowMs,
}: {
    actorId: string;
    ids: string[];
    candidates: LifecycleUserRecord[];
    removedAdminIds: string[];
    patch: UserMutationPatch;
    auditEntries: Array<{ entityId: string; oldValue: string; newValue: string }>;
    auditContext: AuditContext;
    nowMs: number;
}): Promise<void> {
    const expectedTargetsJson = JSON.stringify(
        candidates.map((candidate) => ({
            id: candidate.id,
            role: candidate.role,
            deactivatedAt: candidate.deactivatedAt ? candidate.deactivatedAt.getTime() : null,
        })),
    );
    const postTargetsJson = JSON.stringify(
        candidates.map((candidate) => ({
            id: candidate.id,
            expectedRole: patch.role ?? candidate.role,
            expectedSessionVersion: candidate.sessionVersion + (patch.incrementSessionVersion ? 1 : 0),
            expectedDeactivatedAt: patch.deactivatedAt === undefined
                ? (candidate.deactivatedAt ? candidate.deactivatedAt.getTime() : null)
                : (patch.deactivatedAt ? patch.deactivatedAt.getTime() : null),
        })),
    );
    const auditPayloadJson = JSON.stringify(
        auditEntries.map((entry) => {
            const values = createAuditLogValues({
                userId: actorId,
                action: 'update',
                entityType: 'user',
                entityId: entry.entityId,
                oldValue: entry.oldValue,
                newValue: entry.newValue,
            }, auditContext);
            return {
                id: values.id,
                entityId: entry.entityId,
                oldValue: entry.oldValue,
                newValue: entry.newValue,
            };
        }),
    );

    const updateValues: {
        name?: string;
        role?: UserRole;
        deactivatedAt?: Date | null;
        sessionVersion?: ReturnType<typeof sql>;
        resetToken?: null;
        resetExpires?: null;
        updatedAt: Date;
    } = { updatedAt: new Date(nowMs) };
    if (patch.name !== undefined) updateValues.name = patch.name;
    if (patch.role !== undefined) updateValues.role = patch.role;
    if (patch.deactivatedAt !== undefined) updateValues.deactivatedAt = patch.deactivatedAt;
    if (patch.incrementSessionVersion) {
        updateValues.sessionVersion = sql`${users.sessionVersion} + 1`;
    }
    if (patch.clearResetCredentials) {
        updateValues.resetToken = null;
        updateValues.resetExpires = null;
    }

    const actorStillActiveAdminSql = sql`EXISTS (
        SELECT 1 FROM ${users} actor
        WHERE actor.id = ${actorId}
          AND actor.role = 'admin'
          AND actor.deactivated_at IS NULL
    )`;

    const removedAdminIdsJson = JSON.stringify(removedAdminIds);
    const remainingActiveAdminSql = removedAdminIds.length > 0
        ? sql`(
            SELECT COUNT(*) FROM ${users} rem
            WHERE rem.role = 'admin'
              AND rem.deactivated_at IS NULL
              AND rem.id NOT IN (SELECT value FROM json_each(${removedAdminIdsJson}))
          ) >= 1`
        : undefined;

    const allCandidatesMatchExpectedSql = sql`(
        SELECT COUNT(*) FROM ${users} chk
        WHERE chk.id IN (SELECT json_extract(value, '$.id') FROM json_each(${expectedTargetsJson}))
          AND EXISTS (
              SELECT 1 FROM json_each(${expectedTargetsJson}) j2
              WHERE json_extract(j2.value, '$.id') = chk.id
                AND json_extract(j2.value, '$.role') = chk.role
                AND (
                    (json_extract(j2.value, '$.deactivatedAt') IS NULL AND chk.deactivated_at IS NULL)
                    OR chk.deactivated_at = json_extract(j2.value, '$.deactivatedAt')
                )
          )
    ) = ${candidates.length}`;

    const postNameConditionSql = patch.name !== undefined
        ? sql`AND post.name = ${patch.name}`
        : sql``;

    const allTargetsUpdatedSql = sql`(
        SELECT COUNT(*) FROM ${users} post
        WHERE post.id IN (SELECT json_extract(value, '$.id') FROM json_each(${postTargetsJson}))
          AND EXISTS (
              SELECT 1 FROM json_each(${postTargetsJson}) jp
              WHERE json_extract(jp.value, '$.id') = post.id
                AND post.role = json_extract(jp.value, '$.expectedRole')
                AND post.session_version = json_extract(jp.value, '$.expectedSessionVersion')
                AND post.updated_at = ${nowMs}
                AND (
                    (json_extract(jp.value, '$.expectedDeactivatedAt') IS NULL AND post.deactivated_at IS NULL)
                    OR post.deactivated_at = json_extract(jp.value, '$.expectedDeactivatedAt')
                )
                ${postNameConditionSql}
          )
    ) = ${candidates.length}`;

    const noBatchAuditAtNowSql = sql`NOT EXISTS (
        SELECT 1 FROM ${auditLogs} al
        WHERE al.entity_type = 'user'
          AND al.action = 'update'
          AND al.created_at = ${nowMs}
          AND al.entity_id IN (SELECT json_extract(value, '$.id') FROM json_each(${postTargetsJson}))
    )`;

    const batchStatements: [BatchStatement, ...BatchStatement[]] = [
        db
            .update(users)
            .set(updateValues)
            .where(and(
                sql`${users.id} IN (SELECT json_extract(value, '$.id') FROM json_each(${expectedTargetsJson}))`,
                sql`EXISTS (
                    SELECT 1 FROM json_each(${expectedTargetsJson}) j
                    WHERE json_extract(j.value, '$.id') = ${users.id}
                      AND json_extract(j.value, '$.role') = ${users.role}
                      AND (
                          (json_extract(j.value, '$.deactivatedAt') IS NULL AND ${users.deactivatedAt} IS NULL)
                          OR ${users.deactivatedAt} = json_extract(j.value, '$.deactivatedAt')
                      )
                )`,
                actorStillActiveAdminSql,
                remainingActiveAdminSql,
                allCandidatesMatchExpectedSql,
            )),
        ...(patch.incrementSessionVersion
            ? [
                db.delete(authSessions).where(and(
                    sql`${authSessions.userId} IN (SELECT json_extract(value, '$.id') FROM json_each(${postTargetsJson}))`,
                    allTargetsUpdatedSql,
                    noBatchAuditAtNowSql,
                )),
            ]
            : []),
        // Column order matches `auditLogs` in src/lib/db/schema.ts:
        // id, user_id, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent, created_at.
        db.insert(auditLogs).select(sql`
            SELECT
                json_extract(ja.value, '$.id'),
                ${actorId},
                'update',
                'user',
                json_extract(ja.value, '$.entityId'),
                json_extract(ja.value, '$.oldValue'),
                json_extract(ja.value, '$.newValue'),
                ${auditContext.ipAddress},
                ${auditContext.userAgent},
                ${nowMs}
            FROM json_each(${auditPayloadJson}) ja
            WHERE ${allTargetsUpdatedSql}
              AND ${noBatchAuditAtNowSql}
        `),
    ];

    const batchResults = await db.batch(batchStatements);
    if (getAffectedRows(batchResults[0]) !== candidates.length) {
        const [latestAdmins, latestTargets] = await Promise.all([
            readActiveAdmins(),
            readTargetsByIds(ids),
        ]);
        requireActiveAdmin(latestAdmins, actorId);
        requireAllTargets(latestTargets, ids);
        if (removedAdminIds.length > 0) {
            requireRemainingActiveAdmin(latestAdmins, new Set(removedAdminIds));
        }
        throw new UserLifecycleError('STATE_CONFLICT', 409);
    }
}

function createD1UserLifecycleService(): ReturnType<typeof createUserLifecycleService> {
    return {
        async setLifecycle({ actorId, targetIds, action, auditContext }) {
            const ids = uniqueTargetIds(targetIds);
            const activeAdmins = await readActiveAdmins();
            requireActiveAdmin(activeAdmins, actorId);
            if (action === 'deactivate' && ids.includes(actorId)) {
                throw new UserLifecycleError('SELF_ACTION', 400);
            }
            const targets = await readTargetsByIds(ids);
            requireAllTargets(targets, ids);

            const candidates = targets.filter((target) => (
                action === 'deactivate'
                    ? target.deactivatedAt === null
                    : target.deactivatedAt !== null
            ));

            const removedAdminIds = action === 'deactivate'
                ? candidates
                    .filter((target) => target.role === 'admin')
                    .map((target) => target.id)
                : [];
            if (action === 'deactivate') {
                requireRemainingActiveAdmin(activeAdmins, new Set(removedAdminIds));
            }

            if (candidates.length === 0) {
                return result(ids.length, 0, targets.map((target) => lifecycleState(target)));
            }

            const nowMs = nextMonotonicMs();
            const changedAt = new Date(nowMs);
            const patch: UserMutationPatch = action === 'deactivate'
                ? {
                    deactivatedAt: changedAt,
                    incrementSessionVersion: true,
                    clearResetCredentials: true,
                }
                : {
                    deactivatedAt: null,
                    incrementSessionVersion: true,
                };

            await executeD1UserBatch({
                actorId,
                ids,
                candidates,
                removedAdminIds,
                patch,
                auditEntries: candidates.map((target) => ({
                    entityId: target.id,
                    oldValue: action === 'deactivate' ? 'lifecycle:active' : 'lifecycle:inactive',
                    newValue: action === 'deactivate' ? 'lifecycle:inactive' : 'lifecycle:active',
                })),
                auditContext,
                nowMs,
            });

            const candidateIds = new Set(candidates.map((target) => target.id));
            return result(
                ids.length,
                candidates.length,
                targets.map((target) => lifecycleState(
                    target,
                    candidateIds.has(target.id)
                        ? { deactivatedAt: action === 'deactivate' ? changedAt : null }
                        : {},
                )),
            );
        },

        async updateRoles({ actorId, targetIds, role, auditContext }) {
            const ids = uniqueTargetIds(targetIds);
            const activeAdmins = await readActiveAdmins();
            requireActiveAdmin(activeAdmins, actorId);
            if (role !== 'admin' && ids.includes(actorId)) {
                throw new UserLifecycleError('SELF_ACTION', 400);
            }
            const targets = await readTargetsByIds(ids);
            requireAllTargets(targets, ids);
            const candidates = targets.filter((target) => target.role !== role);

            const removedAdminIds = role !== 'admin'
                ? candidates
                    .filter((target) => target.role === 'admin' && target.deactivatedAt === null)
                    .map((target) => target.id)
                : [];
            if (role !== 'admin') {
                requireRemainingActiveAdmin(activeAdmins, new Set(removedAdminIds));
            }

            if (candidates.length === 0) {
                return result(ids.length, 0, targets.map((target) => lifecycleState(target)));
            }

            const nowMs = nextMonotonicMs();
            await executeD1UserBatch({
                actorId,
                ids,
                candidates,
                removedAdminIds,
                patch: {
                    role,
                    incrementSessionVersion: true,
                    clearResetCredentials: true,
                },
                auditEntries: candidates.map((target) => ({
                    entityId: target.id,
                    oldValue: `role:${target.role}`,
                    newValue: `role:${role}`,
                })),
                auditContext,
                nowMs,
            });

            const candidateIds = new Set(candidates.map((target) => target.id));
            return result(
                ids.length,
                candidates.length,
                targets.map((target) => lifecycleState(
                    target,
                    candidateIds.has(target.id) ? { role } : {},
                )),
            );
        },

        async updateUser({ actorId, targetId, name, role, auditContext }) {
            const [id] = uniqueTargetIds([targetId]);
            const activeAdmins = await readActiveAdmins();
            requireActiveAdmin(activeAdmins, actorId);
            if (role !== undefined && role !== 'admin' && id === actorId) {
                throw new UserLifecycleError('SELF_ACTION', 400);
            }
            const targets = await readTargetsByIds([id]);
            requireAllTargets(targets, [id]);
            const target = targets[0];
            const roleChanged = role !== undefined && role !== target.role;
            const nameChanged = name !== undefined && name !== target.name;

            const removedAdminIds =
                roleChanged && role !== 'admin' && target.role === 'admin' && target.deactivatedAt === null
                    ? [target.id]
                    : [];
            if (removedAdminIds.length > 0) {
                requireRemainingActiveAdmin(activeAdmins, new Set(removedAdminIds));
            }
            if (!roleChanged && !nameChanged) {
                return result(1, 0, [lifecycleState(target)]);
            }

            const nowMs = nextMonotonicMs();
            await executeD1UserBatch({
                actorId,
                ids: [id],
                candidates: [target],
                removedAdminIds,
                patch: {
                    ...(nameChanged ? { name } : {}),
                    ...(roleChanged
                        ? {
                            role,
                            incrementSessionVersion: true,
                            clearResetCredentials: true,
                        }
                        : {}),
                },
                auditEntries: [{
                    entityId: id,
                    oldValue: roleChanged
                        ? `role:${target.role}${nameChanged ? ';name:redacted' : ''}`
                        : 'profile:name-redacted',
                    newValue: roleChanged
                        ? `role:${role}${nameChanged ? ';name:updated' : ''}`
                        : 'profile:name-updated',
                }],
                auditContext,
                nowMs,
            });

            return result(1, 1, [lifecycleState(target, {
                ...(nameChanged ? { name } : {}),
                ...(roleChanged ? { role } : {}),
            })]);
        },
    };
}

export const userLifecycleService = createD1UserLifecycleService();
