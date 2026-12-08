import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppAuthToken as JWT } from '@/lib/auth/types';

const mocks = vi.hoisted(() => ({
    selectLimit: vi.fn(),
    cleanupLimit: vi.fn(),
    insertValues: vi.fn(),
    updateWhere: vi.fn(),
    deleteWhere: vi.fn(),
    logError: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
    db: {
        select: vi.fn(() => ({
            from: vi.fn(() => ({
                where: vi.fn(() => ({
                    limit: mocks.selectLimit,
                    orderBy: vi.fn(() => ({
                        limit: mocks.cleanupLimit,
                    })),
                })),
            })),
        })),
        insert: vi.fn(() => ({
            values: mocks.insertValues,
        })),
        update: vi.fn(() => ({
            set: vi.fn(() => ({
                where: mocks.updateWhere,
            })),
        })),
        delete: vi.fn(() => ({
            where: mocks.deleteWhere,
        })),
    },
}));

vi.mock('@/lib/error-handler', () => ({
    logError: mocks.logError,
}));

import {
    cleanupExpiredRevokedSessions,
    isSessionRevoked,
    resetRevokedSessionCleanupThrottleForTests,
    resolveRevokedSessionExpiry,
    REVOKED_SESSION_CLEANUP_INTERVAL_MS,
    revokeSessionToken,
} from '@/lib/auth/revoked-sessions';
import {
    ADMIN_MAX_SESSION_AGE_SECONDS,
    MEMBER_MAX_SESSION_AGE_SECONDS,
} from '@/lib/auth/session';

const FIXED_NOW_MS = Date.UTC(2026, 6, 1, 12, 0, 0);
const FIXED_NOW_SECONDS = Math.floor(FIXED_NOW_MS / 1000);

describe('revoked session persistence', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        resetRevokedSessionCleanupThrottleForTests();
        mocks.insertValues.mockResolvedValue(undefined);
        mocks.updateWhere.mockResolvedValue(undefined);
        mocks.cleanupLimit.mockResolvedValue([]);
        mocks.deleteWhere.mockResolvedValue(undefined);
    });

    it('detects revoked and active session IDs and skips malformed IDs', async () => {
        mocks.selectLimit.mockResolvedValueOnce([{ sessionId: 'sid-revoked' }]);
        await expect(isSessionRevoked('sid-revoked')).resolves.toBe(true);

        mocks.selectLimit.mockResolvedValueOnce([]);
        await expect(isSessionRevoked('sid-active')).resolves.toBe(false);

        await expect(isSessionRevoked('   ')).resolves.toBe(false);
        await expect(isSessionRevoked('x'.repeat(65))).resolves.toBe(false);
        expect(mocks.selectLimit).toHaveBeenCalledTimes(2);
    });

    it('propagates database errors from isSessionRevoked so session policy fails closed', async () => {
        mocks.selectLimit.mockRejectedValueOnce(new Error('mysql unavailable'));
        await expect(isSessionRevoked('sid-1')).rejects.toThrow('mysql unavailable');
    });

    it('computes retention expiry covering both absolute session ceiling and token exp', () => {
        const adminExpiry = resolveRevokedSessionExpiry({
            id: 'admin-1',
            role: 'admin',
            sid: 'sid-admin',
            sessionIssuedAt: FIXED_NOW_SECONDS - 600,
            exp: FIXED_NOW_SECONDS + 7 * 24 * 60 * 60,
        } as JWT, FIXED_NOW_MS);
        expect(adminExpiry.getTime()).toBe((FIXED_NOW_SECONDS + 7 * 24 * 60 * 60) * 1000);

        const memberExpiry = resolveRevokedSessionExpiry({
            id: 'student-1',
            role: 'student',
            sid: 'sid-student',
            sessionIssuedAt: FIXED_NOW_SECONDS - 3600,
            exp: FIXED_NOW_SECONDS + 7 * 24 * 60 * 60,
        } as JWT, FIXED_NOW_MS);
        expect(memberExpiry.getTime()).toBe(
            (FIXED_NOW_SECONDS - 3600 + MEMBER_MAX_SESSION_AGE_SECONDS) * 1000,
        );

        const shortAdminExpiry = resolveRevokedSessionExpiry({
            id: 'admin-2',
            role: 'admin',
            sid: 'sid-admin-2',
            sessionIssuedAt: FIXED_NOW_SECONDS - 600,
        } as JWT, FIXED_NOW_MS);
        expect(shortAdminExpiry.getTime()).toBe(
            (FIXED_NOW_SECONDS + ADMIN_MAX_SESSION_AGE_SECONDS) * 1000,
        );
    });

    it('persists revoked session idempotently and triggers throttled expired-row cleanup', async () => {
        const token = {
            id: 'user-1',
            role: 'student',
            sid: '11111111-1111-4111-8111-111111111111',
            sessionIssuedAt: FIXED_NOW_SECONDS - 120,
        } as JWT;

        mocks.cleanupLimit.mockResolvedValueOnce([{ sessionId: 'expired-1' }]);

        const revoked = await revokeSessionToken(token, () => FIXED_NOW_MS);
        expect(revoked).toBe(true);
        expect(mocks.insertValues).toHaveBeenCalledWith(expect.objectContaining({
            sessionId: '11111111-1111-4111-8111-111111111111',
            userId: 'user-1',
            revokedAt: new Date(FIXED_NOW_MS),
        }));
        expect(mocks.cleanupLimit).toHaveBeenCalledTimes(1);
        expect(mocks.deleteWhere).toHaveBeenCalledTimes(1);

        // Second revocation within cleanup interval updates on duplicate key and skips cleanup
        mocks.insertValues.mockRejectedValueOnce(
            Object.assign(new Error('UNIQUE constraint failed'), { code: 'SQLITE_CONSTRAINT_UNIQUE' }),
        );
        const second = await revokeSessionToken(token, () => FIXED_NOW_MS + 1000);
        expect(second).toBe(true);
        expect(mocks.updateWhere).toHaveBeenCalledTimes(1);
        expect(mocks.cleanupLimit).toHaveBeenCalledTimes(1);

        // Once throttle window passes, cleanup executes again
        await expect(
            cleanupExpiredRevokedSessions(new Date(FIXED_NOW_MS + REVOKED_SESSION_CLEANUP_INTERVAL_MS)),
        ).resolves.toBe(true);
        expect(mocks.cleanupLimit).toHaveBeenCalledTimes(2);
    });

    it('ignores tokens missing valid sid or userId', async () => {
        await expect(revokeSessionToken(null, () => FIXED_NOW_MS)).resolves.toBe(false);
        await expect(revokeSessionToken({ id: 'user-1' } as JWT, () => FIXED_NOW_MS)).resolves.toBe(false);
        await expect(revokeSessionToken({ sid: 'sid-only' } as JWT, () => FIXED_NOW_MS)).resolves.toBe(false);
        await expect(revokeSessionToken({ id: 'user-1', sid: 'x'.repeat(65) } as JWT, () => FIXED_NOW_MS)).resolves.toBe(false);
        expect(mocks.insertValues).not.toHaveBeenCalled();
    });

    it('logs structured error and does not throw when DB write fails during sign-out', async () => {
        mocks.insertValues.mockRejectedValueOnce(new Error('connection lost'));

        const revoked = await revokeSessionToken({
            id: 'user-1',
            role: 'admin',
            sid: 'sid-fail',
            sessionIssuedAt: FIXED_NOW_SECONDS - 60,
        } as JWT, () => FIXED_NOW_MS);

        expect(revoked).toBe(false);
        expect(mocks.logError).toHaveBeenCalledWith(
            expect.any(Error),
            { action: 'auth.signout.revoke_failed' },
        );
    });
});
