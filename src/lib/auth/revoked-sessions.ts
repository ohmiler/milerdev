import 'server-only';

import type { AppAuthToken as JWT } from '@/lib/auth/types';
import { asc, eq, inArray, lte } from 'drizzle-orm';

import { db } from '@/lib/db';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import { authSessions, revokedSessions } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import {
    ADMIN_MAX_SESSION_AGE_SECONDS,
    MEMBER_MAX_SESSION_AGE_SECONDS,
} from '@/lib/auth/session';

export const REVOKED_SESSION_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
export const REVOKED_SESSION_CLEANUP_BATCH_SIZE = 100;
const MIN_REVOCATION_RETENTION_SECONDS = 7 * 24 * 60 * 60;
const MAX_SESSION_ID_LENGTH = 64;
const MAX_USER_ID_LENGTH = 128;

let nextExpiredCleanupAt = 0;

export function resetRevokedSessionCleanupThrottleForTests(): void {
    nextExpiredCleanupAt = 0;
}

export function resolveRevokedSessionExpiry(token: JWT, nowMs: number): Date {
    const nowSeconds = Math.floor(nowMs / 1000);
    const maxAgeSeconds = token.role === 'admin'
        ? ADMIN_MAX_SESSION_AGE_SECONDS
        : MEMBER_MAX_SESSION_AGE_SECONDS;
    const rawIssuedAt = token.sessionIssuedAt !== undefined ? token.sessionIssuedAt : token.iat;
    const issuedAtSeconds = typeof rawIssuedAt === 'number' && Number.isFinite(rawIssuedAt) && rawIssuedAt > 0
        ? Math.floor(rawIssuedAt)
        : nowSeconds;
    const ceilingExpirySeconds = issuedAtSeconds + maxAgeSeconds;
    const tokenExpSeconds = typeof token.exp === 'number' && Number.isFinite(token.exp) && token.exp > 0
        ? Math.floor(token.exp)
        : 0;
    const minRetentionExpirySeconds = nowSeconds + Math.min(maxAgeSeconds, MIN_REVOCATION_RETENTION_SECONDS);
    const maxRetentionExpirySeconds = nowSeconds + MEMBER_MAX_SESSION_AGE_SECONDS + 60;

    const targetSeconds = Math.min(
        maxRetentionExpirySeconds,
        Math.max(ceilingExpirySeconds, tokenExpSeconds, minRetentionExpirySeconds),
    );
    return new Date(targetSeconds * 1000);
}

/**
 * Check whether an immutable session ID has been explicitly signed out.
 *
 * Intentionally propagates database errors so `applyJwtSessionPolicy` fails closed.
 */
export async function isSessionRevoked(sessionId: string): Promise<boolean> {
    const trimmed = sessionId.trim();
    if (!trimmed || trimmed.length > MAX_SESSION_ID_LENGTH) {
        return false;
    }

    const rows = await db
        .select({ sessionId: revokedSessions.sessionId })
        .from(revokedSessions)
        .where(eq(revokedSessions.sessionId, trimmed))
        .limit(1);

    return rows.length > 0;
}

export async function cleanupExpiredRevokedSessions(now: Date = new Date()): Promise<boolean> {
    const nowMs = now.getTime();
    if (!Number.isFinite(nowMs) || nowMs < nextExpiredCleanupAt) {
        return false;
    }

    nextExpiredCleanupAt = nowMs + REVOKED_SESSION_CLEANUP_INTERVAL_MS;

    const expiredRows = await db
        .select({ sessionId: revokedSessions.sessionId })
        .from(revokedSessions)
        .where(lte(revokedSessions.expiresAt, now))
        .orderBy(asc(revokedSessions.expiresAt))
        .limit(REVOKED_SESSION_CLEANUP_BATCH_SIZE);

    if (expiredRows.length > 0) {
        await db
            .delete(revokedSessions)
            .where(inArray(revokedSessions.sessionId, expiredRows.map((row) => row.sessionId)));
    }

    return true;
}

/**
 * Record an explicitly signed-out JWT session ID in MySQL so stolen copies of
 * that session cannot continue authenticating or sliding via `/api/auth/session`.
 */
export async function revokeSessionToken(
    token: JWT | null | undefined,
    now: () => number = Date.now,
): Promise<boolean> {
    const sessionId = typeof token?.sid === 'string' ? token.sid.trim() : '';
    const userId = typeof token?.id === 'string' ? token.id.trim() : '';
    if (
        !sessionId
        || sessionId.length > MAX_SESSION_ID_LENGTH
        || !userId
        || userId.length > MAX_USER_ID_LENGTH
    ) {
        return false;
    }

    const nowMs = now();
    if (!Number.isFinite(nowMs) || nowMs <= 0) {
        return false;
    }

    const revokedAt = new Date(nowMs);
    const expiresAt = resolveRevokedSessionExpiry(token!, nowMs);

    try {
        await db.insert(revokedSessions).values({
            sessionId,
            userId,
            expiresAt,
            revokedAt,
        });
    } catch (error) {
        if (isDuplicateKeyError(error)) {
            try {
                await db
                    .update(revokedSessions)
                    .set({ expiresAt, revokedAt })
                    .where(eq(revokedSessions.sessionId, sessionId));
            } catch (updateError) {
                logError(updateError instanceof Error ? updateError : new Error(String(updateError)), {
                    action: 'auth.signout.revoke_failed',
                });
                return false;
            }
        } else {
            logError(error instanceof Error ? error : new Error(String(error)), {
                action: 'auth.signout.revoke_failed',
            });
            return false;
        }
    }

    await cleanupExpiredRevokedSessions(revokedAt).catch(() => undefined);
    return true;
}

/**
 * Delete all active Better Auth database sessions for a user (used on password change,
 * password reset, account deactivation, and role promotion).
 */
export async function revokeUserAuthSessions(userId: string): Promise<void> {
    const trimmed = userId.trim();
    if (!trimmed || trimmed.length > MAX_USER_ID_LENGTH) return;
    if (typeof db.delete !== 'function') return;

    await db.delete(authSessions).where(eq(authSessions.userId, trimmed));
}
