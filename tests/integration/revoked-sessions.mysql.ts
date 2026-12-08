import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { AppAuthUser as User } from '@/lib/auth/types';
import type { AppAuthToken as JWT } from '@/lib/auth/types';
import { inArray, sql } from 'drizzle-orm';

import { revokedSessions } from '@/lib/db/schema';
import { applyJwtSessionPolicy } from '@/lib/auth/session';

let db: typeof import('@/lib/db').db;
let service: typeof import('@/lib/auth/revoked-sessions');
const createdSessionIds: string[] = [];

function trackSid(sid: string): string {
    createdSessionIds.push(sid);
    return sid;
}

beforeAll(async () => {
    const target = new URL(process.env.DATABASE_URL ?? 'invalid');
    if (
        target.protocol !== 'mysql:'
        || target.hostname !== '127.0.0.1'
        || !['/milerdev_e2e', '/milerdev_email_verification_e2e'].includes(target.pathname)
    ) {
        throw new Error('Revoked-session integration tests require a dedicated loopback E2E database');
    }

    ({ db } = await import('@/lib/db'));
    service = await import('@/lib/auth/revoked-sessions');
    await db.execute(sql`SELECT 1`);
});

afterAll(async () => {
    if (!db) return;
    if (createdSessionIds.length > 0) {
        await db.delete(revokedSessions).where(inArray(revokedSessions.sessionId, createdSessionIds));
    }
    await db.$client.end();
});

describe('real MySQL sign-out session revocation', () => {
    it('revokes a signed-out session while keeping another concurrent session for the same user active', async () => {
        const userId = `revoked-session-user-${randomUUID()}`;
        const loadUserState = async () => ({
            role: 'admin',
            sessionVersion: 2,
            deactivatedAt: null,
        });

        const sessionA = await applyJwtSessionPolicy({
            token: {} as JWT,
            user: { id: userId } as User,
            loadUserState,
            isSessionRevoked: service.isSessionRevoked,
        });
        const sessionB = await applyJwtSessionPolicy({
            token: {} as JWT,
            user: { id: userId } as User,
            loadUserState,
            isSessionRevoked: service.isSessionRevoked,
        });

        expect(sessionA?.sid).toBeTruthy();
        expect(sessionB?.sid).toBeTruthy();
        expect(sessionA!.sid).not.toBe(sessionB!.sid);
        trackSid(sessionA!.sid!);
        trackSid(sessionB!.sid!);

        // Before sign-out, both sessions are accepted.
        await expect(applyJwtSessionPolicy({
            token: { ...sessionA! },
            loadUserState,
            isSessionRevoked: service.isSessionRevoked,
        })).resolves.toMatchObject({ id: userId, sid: sessionA!.sid });

        // Explicitly sign out session A (twice to verify idempotency).
        await expect(service.revokeSessionToken(sessionA)).resolves.toBe(true);
        await expect(service.revokeSessionToken(sessionA)).resolves.toBe(true);
        await expect(service.isSessionRevoked(sessionA!.sid!)).resolves.toBe(true);

        // Stolen copy of session A (even with a newer iat/exp) is now rejected.
        await expect(applyJwtSessionPolicy({
            token: { ...sessionA!, iat: Math.floor(Date.now() / 1000) + 10 },
            loadUserState,
            isSessionRevoked: service.isSessionRevoked,
        })).resolves.toBeNull();

        // Session B on another device stays valid.
        await expect(applyJwtSessionPolicy({
            token: { ...sessionB! },
            loadUserState,
            isSessionRevoked: service.isSessionRevoked,
        })).resolves.toMatchObject({ id: userId, sid: sessionB!.sid });
    });

    it('prunes only expired revoked_sessions rows while preserving active revocations', async () => {
        const now = new Date();
        const expiredSid = trackSid(`expired-${randomUUID()}`);
        const activeSid = trackSid(`active-${randomUUID()}`);
        const userId = `cleanup-user-${randomUUID()}`;

        await db.insert(revokedSessions).values([
            {
                sessionId: expiredSid,
                userId,
                revokedAt: new Date(now.getTime() - 120_000),
                expiresAt: new Date(now.getTime() - 60_000),
            },
            {
                sessionId: activeSid,
                userId,
                revokedAt: now,
                expiresAt: new Date(now.getTime() + 3_600_000),
            },
        ]);

        service.resetRevokedSessionCleanupThrottleForTests();
        await expect(service.cleanupExpiredRevokedSessions(now)).resolves.toBe(true);

        await expect(service.isSessionRevoked(expiredSid)).resolves.toBe(false);
        await expect(service.isSessionRevoked(activeSid)).resolves.toBe(true);
    });
});
