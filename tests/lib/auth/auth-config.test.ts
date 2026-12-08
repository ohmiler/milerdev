import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    logError: vi.fn(),
}));

vi.unmock('@/lib/auth');
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));

import {
    authServer,
    logAuthError,
    normalizeAuthErrorType,
    shouldUseSecureAuthCookies,
} from '@/lib/auth';
import {
    ADMIN_MAX_SESSION_AGE_SECONDS,
    isAuthorizedDatabaseSession,
    MEMBER_MAX_SESSION_AGE_SECONDS,
} from '@/lib/auth/session';

describe('Better Auth configuration and security policy', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('configures Better Auth on /api/auth with implicit account linking disabled', () => {
        expect(authServer.options.basePath).toBe('/api/auth');
        expect(authServer.options.account?.accountLinking?.enabled).toBe(false);
    });

    it('uses secure auth cookies in production except on loopback HTTP URLs', () => {
        expect(shouldUseSecureAuthCookies({ NODE_ENV: 'development' })).toBe(false);
        expect(shouldUseSecureAuthCookies({ NODE_ENV: 'production', AUTH_URL: 'https://milerdev.com' })).toBe(true);
        expect(shouldUseSecureAuthCookies({ NODE_ENV: 'production', AUTH_URL: 'http://127.0.0.1:3000' })).toBe(false);
        expect(shouldUseSecureAuthCookies({ NODE_ENV: 'production', NEXTAUTH_URL: 'http://localhost:3000' })).toBe(false);
        expect(shouldUseSecureAuthCookies({ NODE_ENV: 'production', AUTH_URL: 'http://127.0.0.1:3100' })).toBe(false);
        expect(shouldUseSecureAuthCookies({ NODE_ENV: 'production', AUTH_URL: 'http://localhost.evil.test' })).toBe(true);
        expect(shouldUseSecureAuthCookies({ NODE_ENV: 'production', AUTH_URL: 'http://127.0.0.1.evil.test' })).toBe(true);
        expect(shouldUseSecureAuthCookies({ NODE_ENV: 'production', AUTH_URL: 'not-a-valid-url' })).toBe(true);
        // Mixed production + stray loopback URL must NOT downgrade cookies to insecure.
        expect(shouldUseSecureAuthCookies({
            NODE_ENV: 'production',
            AUTH_URL: 'https://milerdev.com',
            NEXTAUTH_URL: 'http://localhost:3000',
        })).toBe(true);
        expect(shouldUseSecureAuthCookies({
            NODE_ENV: 'production',
            AUTH_URL: 'https://milerdev.com',
            E2E_LOCAL_MODE: '1',
        })).toBe(false);
    });

    it('normalizes auth error types and logs only unexpected errors', () => {
        expect(normalizeAuthErrorType('CredentialsSignin')).toBe('credentials_signin');
        expect(normalizeAuthErrorType('OAuthAccountNotLinked')).toBe('o_auth_account_not_linked');

        const expectedError = Object.assign(new Error('Invalid credentials'), { type: 'CredentialsSignin' });
        logAuthError(expectedError);
        expect(mocks.logError).not.toHaveBeenCalled();

        const unexpectedError = Object.assign(new Error('DB down'), { type: 'AdapterError' });
        logAuthError(unexpectedError);
        expect(mocks.logError).toHaveBeenCalledWith(unexpectedError, {
            action: 'auth.adapter_error_failed',
        });
    });

    it('enforces live deactivated status, valid roles, and admin/member session ceilings', () => {
        const nowMs = Date.UTC(2026, 6, 1, 12, 0, 0);
        const now = () => nowMs;

        expect(isAuthorizedDatabaseSession({
            user: { role: 'student', sessionVersion: 0, deactivatedAt: null },
            sessionCreatedAt: new Date(nowMs - (MEMBER_MAX_SESSION_AGE_SECONDS - 60) * 1000),
            now,
        })).toBe(true);

        expect(isAuthorizedDatabaseSession({
            user: { role: 'student', sessionVersion: 0, deactivatedAt: new Date(nowMs - 1000) },
            sessionCreatedAt: new Date(nowMs - 1000),
            now,
        })).toBe(false);

        expect(isAuthorizedDatabaseSession({
            user: { role: 'admin', sessionVersion: 0, deactivatedAt: null },
            sessionCreatedAt: new Date(nowMs - (ADMIN_MAX_SESSION_AGE_SECONDS + 1) * 1000),
            now,
        })).toBe(false);

        expect(isAuthorizedDatabaseSession({
            user: { role: 'unknown', sessionVersion: 0, deactivatedAt: null },
            sessionCreatedAt: new Date(nowMs - 1000),
            now,
        })).toBe(false);
    });
});
