import { describe, expect, it, vi } from 'vitest';
import type { AppSession as Session, AppAuthUser as User } from '@/lib/auth/types';
import type { AppAuthToken as JWT } from '@/lib/auth/types';

import {
    ADMIN_MAX_SESSION_AGE_SECONDS,
    applyJwtSessionPolicy,
    exposeAuthorizedSession,
    MEMBER_MAX_SESSION_AGE_SECONDS,
} from '@/lib/auth/session';

const FIXED_NOW_MS = Date.UTC(2026, 6, 1, 12, 0, 0);
const FIXED_NOW_SECONDS = Math.floor(FIXED_NOW_MS / 1000);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function token(overrides: Partial<JWT> = {}): JWT {
    return {
        id: 'user-1',
        role: 'admin',
        sessionVersion: 0,
        sid: '11111111-1111-4111-8111-111111111111',
        sessionIssuedAt: FIXED_NOW_SECONDS - 60,
        ...overrides,
    } as JWT;
}

describe('JWT session policy', () => {
    it('exports 24h admin and 30d member absolute session ceilings', () => {
        expect(ADMIN_MAX_SESSION_AGE_SECONDS).toBe(24 * 60 * 60);
        expect(MEMBER_MAX_SESSION_AGE_SECONDS).toBe(30 * 24 * 60 * 60);
    });

    it.each([undefined, -1, 1.5, 2])('rejects credentials sign-in without current proof (%s)', async (sessionVersion) => {
        await expect(applyJwtSessionPolicy({
            token: token(),
            user: { id: 'user-1', sessionVersion },
            accountProvider: 'credentials',
            loadUserState: async () => ({ role: 'student', sessionVersion: 3, deactivatedAt: null }),
            now: () => FIXED_NOW_MS,
        })).resolves.toBeNull();
    });

    it('keeps an issued token stale if reset commits just after the state check', async () => {
        const issued = await applyJwtSessionPolicy({
            token: token(), user: { id: 'user-1', sessionVersion: 2 }, accountProvider: 'credentials',
            loadUserState: async () => ({ role: 'student', sessionVersion: 2, deactivatedAt: null }),
            now: () => FIXED_NOW_MS,
        });
        expect(issued?.sessionVersion).toBe(2);
        await expect(applyJwtSessionPolicy({
            token: issued!,
            loadUserState: async () => ({ role: 'student', sessionVersion: 3, deactivatedAt: null }),
            now: () => FIXED_NOW_MS + 1000,
        })).resolves.toBeNull();
    });

    it('loads role and session version and stamps immutable sid and sessionIssuedAt at sign-in', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 3,
            deactivatedAt: null,
        });

        const result = await applyJwtSessionPolicy({
            token: token({
                role: 'admin',
                sessionVersion: 99,
                sid: 'stale-sid-must-be-replaced',
                sessionIssuedAt: 100,
            }),
            user: { id: 'user-1' } as User,
            loadUserState,
            now: () => FIXED_NOW_MS,
        });

        expect(loadUserState).toHaveBeenCalledWith('user-1');
        expect(result).toMatchObject({
            id: 'user-1',
            role: 'student',
            sessionVersion: 3,
            sessionIssuedAt: FIXED_NOW_SECONDS,
        });
        expect(result?.sid).toMatch(UUID_REGEX);
        expect(result?.sid).not.toBe('stale-sid-must-be-replaced');
    });

    it('preserves immutable sid and sessionIssuedAt across subsequent token evaluations', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 1,
            deactivatedAt: null,
        });
        const issued = await applyJwtSessionPolicy({
            token: {} as JWT,
            user: { id: 'user-1' } as User,
            loadUserState,
            now: () => FIXED_NOW_MS,
        });

        const refreshed = await applyJwtSessionPolicy({
            token: { ...issued!, iat: FIXED_NOW_SECONDS + 3600 },
            loadUserState,
            now: () => FIXED_NOW_MS + 3_600_000,
        });

        expect(refreshed?.sid).toBe(issued?.sid);
        expect(refreshed?.sessionIssuedAt).toBe(FIXED_NOW_SECONDS);
    });

    it('backfills sid and freezes sessionIssuedAt from iat for pre-rollout tokens', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 0,
            deactivatedAt: null,
        });
        const preRolloutIat = FIXED_NOW_SECONDS - 120;

        const result = await applyJwtSessionPolicy({
            token: token({
                sid: undefined,
                sessionIssuedAt: undefined,
                iat: preRolloutIat,
            }),
            loadUserState,
            now: () => FIXED_NOW_MS,
        });

        expect(result?.sid).toMatch(UUID_REGEX);
        expect(result?.sessionIssuedAt).toBe(preRolloutIat);
    });

    it('rejects subsequent tokens lacking both sessionIssuedAt and iat', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 0,
            deactivatedAt: null,
        });

        const result = await applyJwtSessionPolicy({
            token: token({ sessionIssuedAt: undefined, iat: undefined }),
            loadUserState,
            now: () => FIXED_NOW_MS,
        });

        expect(result).toBeNull();
    });

    it.each([0, -100, Number.NaN, Number.POSITIVE_INFINITY, 'invalid' as unknown as number])(
        'fails closed when sessionIssuedAt is invalid (%s) even if iat is present',
        async (badIssuedAt) => {
            const loadUserState = vi.fn().mockResolvedValue({
                role: 'student',
                sessionVersion: 0,
                deactivatedAt: null,
            });

            const result = await applyJwtSessionPolicy({
                token: token({
                    sessionIssuedAt: badIssuedAt,
                    iat: FIXED_NOW_SECONDS - 60,
                }),
                loadUserState,
                now: () => FIXED_NOW_MS,
            });

            expect(result).toBeNull();
        },
    );

    it('enforces the 24-hour absolute session ceiling for admins', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'admin',
            sessionVersion: 0,
            deactivatedAt: null,
        });

        const withinCeiling = await applyJwtSessionPolicy({
            token: token({ role: 'admin', sessionIssuedAt: FIXED_NOW_SECONDS }),
            loadUserState,
            now: () => FIXED_NOW_MS + (ADMIN_MAX_SESSION_AGE_SECONDS - 1) * 1000,
        });
        expect(withinCeiling).not.toBeNull();

        const atCeiling = await applyJwtSessionPolicy({
            token: token({ role: 'admin', sessionIssuedAt: FIXED_NOW_SECONDS }),
            loadUserState,
            now: () => FIXED_NOW_MS + ADMIN_MAX_SESSION_AGE_SECONDS * 1000,
        });
        expect(atCeiling).toBeNull();
    });

    it.each(['student', 'instructor'] as const)('enforces the 30-day absolute session ceiling for %s', async (role) => {
        const loadUserState = vi.fn().mockResolvedValue({
            role,
            sessionVersion: 0,
            deactivatedAt: null,
        });

        const withinCeiling = await applyJwtSessionPolicy({
            token: token({ role, sessionIssuedAt: FIXED_NOW_SECONDS }),
            loadUserState,
            now: () => FIXED_NOW_MS + (MEMBER_MAX_SESSION_AGE_SECONDS - 1) * 1000,
        });
        expect(withinCeiling).not.toBeNull();

        const atCeiling = await applyJwtSessionPolicy({
            token: token({ role, sessionIssuedAt: FIXED_NOW_SECONDS }),
            loadUserState,
            now: () => FIXED_NOW_MS + MEMBER_MAX_SESSION_AGE_SECONDS * 1000,
        });
        expect(atCeiling).toBeNull();
    });

    it('immediately enforces the 24-hour admin ceiling when a long-lived member is promoted to admin', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'admin',
            sessionVersion: 0,
            deactivatedAt: null,
        });

        const result = await applyJwtSessionPolicy({
            token: token({
                role: 'student',
                sessionIssuedAt: FIXED_NOW_SECONDS - ADMIN_MAX_SESSION_AGE_SECONDS - 60,
            }),
            loadUserState,
            now: () => FIXED_NOW_MS,
        });

        expect(result).toBeNull();
    });

    it('allows 60 seconds of future clock skew on sessionIssuedAt and rejects beyond 60 seconds', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 0,
            deactivatedAt: null,
        });

        const withinSkew = await applyJwtSessionPolicy({
            token: token({ sessionIssuedAt: FIXED_NOW_SECONDS + 60 }),
            loadUserState,
            now: () => FIXED_NOW_MS,
        });
        expect(withinSkew).not.toBeNull();

        const beyondSkew = await applyJwtSessionPolicy({
            token: token({ sessionIssuedAt: FIXED_NOW_SECONDS + 61 }),
            loadUserState,
            now: () => FIXED_NOW_MS,
        });
        expect(beyondSkew).toBeNull();
    });

    it('accepts a pre-migration token only while the database version is zero', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 0,
            deactivatedAt: null,
        });

        const result = await applyJwtSessionPolicy({
            token: token({ sessionVersion: undefined }),
            loadUserState,
            now: () => FIXED_NOW_MS,
        });

        expect(result).toMatchObject({ sessionVersion: 0 });
    });

    it('rejects a stale token after credential rotation', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 2,
            deactivatedAt: null,
        });

        const result = await applyJwtSessionPolicy({
            token: token({ sessionVersion: 1 }),
            loadUserState,
            now: () => FIXED_NOW_MS,
        });

        expect(result).toBeNull();
    });

    it('refreshes a demoted administrator role immediately', async () => {
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 0,
            deactivatedAt: null,
        });

        const result = await applyJwtSessionPolicy({
            token: token({ role: 'admin' }),
            loadUserState,
            now: () => FIXED_NOW_MS,
        });

        expect(result).toMatchObject({ role: 'student' });
    });

    it('fails closed when the account no longer exists', async () => {
        const result = await applyJwtSessionPolicy({
            token: token(),
            loadUserState: vi.fn().mockResolvedValue(null),
            now: () => FIXED_NOW_MS,
        });

        expect(result).toBeNull();
    });

    it('rejects an inactive account even during a new sign-in callback', async () => {
        const result = await applyJwtSessionPolicy({
            token: token(),
            user: { id: 'user-1' } as User,
            loadUserState: vi.fn().mockResolvedValue({
                role: 'student',
                sessionVersion: 4,
                deactivatedAt: new Date('2026-07-24T00:00:00.000Z'),
            }),
            now: () => FIXED_NOW_MS,
        });

        expect(result).toBeNull();
    });

    it('does not restore a token issued before deactivate-reactivate rotation', async () => {
        const result = await applyJwtSessionPolicy({
            token: token({ sessionVersion: 3 }),
            loadUserState: vi.fn().mockResolvedValue({
                role: 'student',
                sessionVersion: 5,
                deactivatedAt: null,
            }),
            now: () => FIXED_NOW_MS,
        });

        expect(result).toBeNull();
    });

    it('fails closed when current account state cannot be loaded', async () => {
        const result = await applyJwtSessionPolicy({
            token: token(),
            loadUserState: vi.fn().mockRejectedValue(new Error('database unavailable')),
            now: () => FIXED_NOW_MS,
        });

        expect(result).toBeNull();
    });

    it('rejects a token whose immutable sid has been explicitly revoked on sign-out', async () => {
        const isSessionRevoked = vi.fn().mockResolvedValue(true);

        const result = await applyJwtSessionPolicy({
            token: token({ role: 'admin', sid: '22222222-2222-4222-8222-222222222222' }),
            loadUserState: vi.fn().mockResolvedValue({
                role: 'admin',
                sessionVersion: 0,
                deactivatedAt: null,
            }),
            isSessionRevoked,
            now: () => FIXED_NOW_MS,
        });

        expect(isSessionRevoked).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');
        expect(result).toBeNull();
    });

    it('fails closed when the revoked-session lookup throws', async () => {
        const isSessionRevoked = vi.fn().mockRejectedValue(new Error('database unavailable'));

        const result = await applyJwtSessionPolicy({
            token: token({ role: 'student', sid: '33333333-3333-4333-8333-333333333333' }),
            loadUserState: vi.fn().mockResolvedValue({
                role: 'student',
                sessionVersion: 0,
                deactivatedAt: null,
            }),
            isSessionRevoked,
            now: () => FIXED_NOW_MS,
        });

        expect(isSessionRevoked).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333');
        expect(result).toBeNull();
    });

    it('allows an unrevoked sid and skips lookup when backfilling a pre-rollout token without sid', async () => {
        const isSessionRevoked = vi.fn().mockResolvedValue(false);
        const loadUserState = vi.fn().mockResolvedValue({
            role: 'student',
            sessionVersion: 0,
            deactivatedAt: null,
        });

        const active = await applyJwtSessionPolicy({
            token: token({ role: 'student', sid: '44444444-4444-4444-8444-444444444444' }),
            loadUserState,
            isSessionRevoked,
            now: () => FIXED_NOW_MS,
        });
        expect(active?.sid).toBe('44444444-4444-4444-8444-444444444444');
        expect(isSessionRevoked).toHaveBeenCalledTimes(1);

        const preRollout = await applyJwtSessionPolicy({
            token: token({ role: 'student', sid: undefined, sessionIssuedAt: undefined, iat: FIXED_NOW_SECONDS - 60 }),
            loadUserState,
            isSessionRevoked,
            now: () => FIXED_NOW_MS,
        });
        expect(preRollout?.sid).toMatch(UUID_REGEX);
        expect(isSessionRevoked).toHaveBeenCalledTimes(1);
    });

    it('exposes only the database-authorized identity and role to the session', () => {
        const session = {
            user: { id: '', role: '', name: 'Student' },
            expires: new Date(Date.now() + 60_000).toISOString(),
        } as Session;

        const exposed = exposeAuthorizedSession(session, token({ role: 'student' }));
        expect(exposed).toMatchObject({
            user: { id: 'user-1', role: 'student', name: 'Student' },
        });
        expect(exposed.user).not.toHaveProperty('sid');
        expect(exposed.user).not.toHaveProperty('sessionIssuedAt');
    });
});
