import { createHash } from 'crypto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MySqlDialect } from 'drizzle-orm/mysql-core';
import type { SQL } from 'drizzle-orm';

// The reset route answers first and does the account work in after(). Queue that work here so a
// test can check the answer alone and then run the work before asserting its effects.
const afterTasks = vi.hoisted(() => [] as Array<() => unknown>);
vi.mock('next/server', async (importOriginal) => ({
    ...(await importOriginal<typeof import('next/server')>()),
    after: (task: () => unknown) => { afterTasks.push(task); },
}));
async function runAfterTasks() {
    for (const task of afterTasks.splice(0)) await task();
}

vi.mock('@/lib/auth/password-storage', () => ({
    hashNewPassword: vi.fn().mockResolvedValue('$argon2id$test-hash'),
    verifyPassword: vi.fn(),
}));

// Mock auth
vi.mock('@/lib/auth', () => ({
    auth: vi.fn(),
}));

// Mock email
vi.mock('@/lib/notifications/email', () => ({
    sendPasswordResetEmail: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/error-handler', () => ({
    logError: vi.fn(),
}));

// Mock cuid2
vi.mock('@paralleldrive/cuid2', () => ({
    createId: vi.fn().mockReturnValue('mock-cuid-token'),
}));

// Mock shared auth rate-limit (allow all requests by default)
vi.mock('@/lib/auth/rate-limit', () => ({
    consumeAuthRateLimit: vi.fn().mockResolvedValue({
        success: true,
        remaining: 10,
        resetTime: Date.now() + 60000,
    }),
    authRateLimitUnavailableResponse: vi.fn().mockImplementation(() =>
        new Response(
            JSON.stringify({ error: 'Service temporarily unavailable.' }),
            { status: 503 }
        )
    ),
}));

// Mock existing response/IP helpers
vi.mock('@/lib/security/rate-limit', () => ({
    getClientIP: vi.fn().mockReturnValue('127.0.0.1'),
    getClientThrottleKey: vi.fn().mockReturnValue('127.0.0.1'),
    rateLimits: {
        auth: { maxRequests: 5, windowMs: 60000 },
        sensitive: { maxRequests: 10, windowMs: 60000 },
        general: { maxRequests: 100, windowMs: 60000 },
    },
    rateLimitResponse: vi.fn().mockReturnValue(
        new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 })
    ),
}));

// Track DB operations for assertions
const mockDbState = {
    selectResult: [] as unknown[],
    insertCalled: false,
    updateSet: null as Record<string, unknown> | null,
    updateWhere: null as SQL | null,
    updateWhereArgs: [] as unknown[],
    updateAffectedRows: 1,
    deleteCalled: false,
    batchCalled: false,
    batchError: null as Error | null,
};

vi.mock('@/lib/db', () => ({
    db: {
        select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                    limit: vi.fn().mockImplementation(() => Promise.resolve(mockDbState.selectResult)),
                }),
            }),
        }),
        insert: vi.fn().mockReturnValue({
            values: vi.fn().mockImplementation(() => {
                mockDbState.insertCalled = true;
                return Promise.resolve();
            }),
        }),
        update: vi.fn().mockReturnValue({
            set: vi.fn().mockImplementation((data: Record<string, unknown>) => {
                mockDbState.updateSet = data;
                return {
                    where: vi.fn().mockImplementation((condition: SQL) => {
                        mockDbState.updateWhere = condition;
                        mockDbState.updateWhereArgs.push(condition);
                        return Promise.resolve([
                            { affectedRows: mockDbState.updateAffectedRows },
                        ]);
                    }),
                };
            }),
        }),
        delete: vi.fn().mockReturnValue({
            where: vi.fn().mockImplementation(() => {
                mockDbState.deleteCalled = true;
                return Promise.resolve([{ affectedRows: 1 }]);
            }),
        }),
        batch: vi.fn().mockImplementation(async (queries: Promise<unknown>[]) => {
            mockDbState.batchCalled = true;
            if (mockDbState.batchError) {
                throw mockDbState.batchError;
            }
            return Promise.all(queries);
        }),
        query: {
            users: { findFirst: vi.fn() },
        },
    },
}));

import { auth } from '@/lib/auth';
import { sendPasswordResetEmail } from '@/lib/notifications/email';
import { logError } from '@/lib/error-handler';
import * as passwordStorage from '@/lib/auth/password-storage';
import { PasswordSecurityError } from '@/lib/auth/password-errors';
import { consumeAuthRateLimit } from '@/lib/auth/rate-limit';

const mockedAuth = vi.mocked(auth);
const mockedSendPasswordResetEmail = vi.mocked(sendPasswordResetEmail);
const mockedLogError = vi.mocked(logError);
const mockedBcrypt = vi.mocked(passwordStorage);
const mockedRateLimit = vi.mocked(consumeAuthRateLimit);

function makeRequest(url: string, body: Record<string, unknown>, method = 'POST') {
    return new Request(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

// ============================================================
// RESET PASSWORD TESTS
// ============================================================
describe('POST /api/auth/reset-password', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        afterTasks.length = 0;
        mockedBcrypt.verifyPassword.mockReset();
        mockedBcrypt.hashNewPassword.mockReset().mockResolvedValue('$argon2id$test-hash');
        mockDbState.selectResult = [];
        mockDbState.insertCalled = false;
        mockDbState.updateSet = null;
        mockDbState.updateWhere = null;
        mockDbState.updateWhereArgs = [];
        mockDbState.updateAffectedRows = 1;
        mockDbState.deleteCalled = false;
        mockDbState.batchCalled = false;
        mockDbState.batchError = null;
        mockedRateLimit.mockReset().mockResolvedValue({ success: true, remaining: 10, resetTime: Date.now() + 60000 });
    });

    async function callReset(body: Record<string, unknown>) {
        const mod = await import('@/app/api/auth/reset-password/route');
        const response = await mod.POST(makeRequest('http://localhost:3000/api/auth/reset-password', body));
        await runAfterTasks();
        return response;
    }

    it('answers before it reads the account or sends anything', async () => {
        afterTasks.length = 0;
        mockDbState.selectResult = [{ id: 'user-1', email: 'user@example.com', name: 'User', deactivatedAt: null }];
        const mod = await import('@/app/api/auth/reset-password/route');

        const response = await mod.POST(makeRequest('http://localhost:3000/api/auth/reset-password', { email: 'user@example.com' }));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ message: 'ตรวจสอบคำขอแล้ว', retryAfterSeconds: 300 });
        expect(afterTasks).toHaveLength(1);
        expect(mockDbState.updateSet).toBeNull();
        expect(sendPasswordResetEmail).not.toHaveBeenCalled();

        await runAfterTasks();
        expect(mockDbState.updateSet?.resetToken).toBeTruthy();
        expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    });

    it('should return the same neutral cooldown contract for every account state', async () => {
        const expected = {
            message: 'ตรวจสอบคำขอแล้ว',
            retryAfterSeconds: 300,
        };

        mockDbState.selectResult = [];
        const missingAccount = await callReset({ email: 'nobody@example.com' });

        mockDbState.selectResult = [{
            id: 'inactive-user',
            email: 'inactive@example.com',
            name: 'Inactive',
            deactivatedAt: new Date('2026-07-24T00:00:00.000Z'),
        }];
        const inactiveAccount = await callReset({ email: 'inactive@example.com' });

        mockDbState.selectResult = [{
            id: 'active-user',
            email: 'active@example.com',
            name: 'Active',
            resetToken: 'existing-token-hash',
            resetExpires: new Date(Date.now() + 58 * 60 * 1000),
            deactivatedAt: null,
        }];
        const activeAccount = await callReset({ email: 'active@example.com' });

        await expect(missingAccount.json()).resolves.toEqual(expected);
        await expect(inactiveAccount.json()).resolves.toEqual(expected);
        await expect(activeAccount.json()).resolves.toEqual(expected);
    });

    it('should return success even for non-existent email (anti-enumeration)', async () => {
        mockDbState.selectResult = [];
        const res = await callReset({ email: 'nobody@example.com' });
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.message).toBe('ตรวจสอบคำขอแล้ว');
    });

    it('should return success for existing email', async () => {
        mockDbState.selectResult = [{ id: 'user-1', email: 'user@example.com', name: 'User', deactivatedAt: null }];
        const res = await callReset({ email: 'user@example.com' });
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.message).toBe('ตรวจสอบคำขอแล้ว');
    });

    it('should generate reset token for existing user', async () => {
        mockDbState.selectResult = [{ id: 'user-1', email: 'user@example.com', name: 'User', deactivatedAt: null }];
        await callReset({ email: 'user@example.com' });
        expect(mockDbState.updateSet).toBeTruthy();
        expect(mockDbState.updateSet).toHaveProperty('resetToken');
        expect(mockDbState.updateSet).toHaveProperty('resetExpires');
    });

    it('should validate the return destination before putting it in a reset email', async () => {
        mockDbState.selectResult = [{
            id: 'user-1',
            email: 'user@example.com',
            name: 'User',
            deactivatedAt: null,
        }];

        await callReset({
            email: 'user@example.com',
            callbackUrl: 'https://evil.example/steal-token',
        });

        expect(mockedSendPasswordResetEmail).toHaveBeenCalledWith(expect.objectContaining({
            returnTo: '/dashboard',
        }));
    });

    it('should return the generic success shape without issuing a token for an inactive user', async () => {
        mockDbState.selectResult = [{
            id: 'user-1',
            email: 'user@example.com',
            name: 'User',
            deactivatedAt: new Date('2026-07-24T00:00:00.000Z'),
        }];

        const res = await callReset({ email: 'user@example.com' });

        expect(res.status).toBe(200);
        expect(mockDbState.updateSet).toBeNull();
        expect(mockedSendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('should not email a token when deactivation wins the conditional issue race', async () => {
        mockDbState.selectResult = [{
            id: 'user-1',
            email: 'user@example.com',
            name: 'User',
            deactivatedAt: null,
        }];
        mockDbState.updateAffectedRows = 0;

        const res = await callReset({ email: 'user@example.com' });

        expect(res.status).toBe(200);
        expect(mockedSendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('should clear reset token if email delivery fails', async () => {
        mockedSendPasswordResetEmail.mockResolvedValueOnce(false);
        mockDbState.selectResult = [{ id: 'user-1', email: 'user@example.com', name: 'User', deactivatedAt: null }];

        const res = await callReset({ email: 'user@example.com' });

        expect(res.status).toBe(200);
        expect(mockDbState.updateSet).toEqual({
            resetToken: null,
            resetExpires: null,
        });
    });

    it('should not invalidate a fresh reset token on duplicate requests', async () => {
        mockDbState.selectResult = [{
            id: 'user-1',
            email: 'user@example.com',
            name: 'User',
            resetToken: 'existing-token-hash',
            resetExpires: new Date(Date.now() + 58 * 60 * 1000),
            deactivatedAt: null,
        }];

        const res = await callReset({ email: 'user@example.com' });

        expect(res.status).toBe(200);
        expect(mockDbState.updateSet).toBeNull();
        expect(mockedSendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('should reject invalid email format', async () => {
        const res = await callReset({ email: 'not-valid' });
        expect(res.status).toBe(400);
    });

    it('should reject overly long emails (>255 chars) and malformed JSON with 400', async () => {
        const longEmailRes = await callReset({ email: `${'a'.repeat(245)}@example.com` });
        expect(longEmailRes.status).toBe(400);
        expect(afterTasks).toHaveLength(0);
        expect(mockedRateLimit).toHaveBeenCalledTimes(1);

        const mod = await import('@/app/api/auth/reset-password/route');
        const badJsonRes = await mod.POST(new Request('http://localhost:3000/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{',
        }));
        expect(badJsonRes.status).toBe(400);
    });

    it('enforces MySQL-backed per-email 5m and hourly rate limits keyed by sha256(normalizedEmail)', async () => {
        mockDbState.selectResult = [{ id: 'user-1', email: 'user@example.com', name: 'User', deactivatedAt: null }];
        const res = await callReset({ email: '  USER@Example.COM  ' });

        expect(res.status).toBe(200);
        const expectedHash = createHash('sha256').update('user@example.com').digest('hex');
        expect(mockedRateLimit).toHaveBeenCalledTimes(4);
        expect(mockedRateLimit).toHaveBeenNthCalledWith(2, {
            namespace: 'reset-email-5m',
            identifier: expectedHash,
            maxRequests: 1,
            windowMs: 5 * 60 * 1000,
        });
        expect(mockedRateLimit).toHaveBeenNthCalledWith(3, {
            namespace: 'reset-email-hour',
            identifier: expectedHash,
            maxRequests: 3,
            windowMs: 60 * 60 * 1000,
        });
        expect(mockedRateLimit).toHaveBeenNthCalledWith(4, {
            namespace: 'reset-global-hour',
            identifier: 'all',
            maxRequests: 120,
            windowMs: 60 * 60 * 1000,
        });
        expect(mockedRateLimit.mock.calls[1][0].identifier).not.toContain('@');
        expect(mockDbState.updateWhereArgs).toHaveLength(1);
    });

    it('rejects requests with 429 when global reset circuit breaker trips', async () => {
        mockedRateLimit
            .mockResolvedValueOnce({ success: true, remaining: 4, resetTime: Date.now() + 60000 })
            .mockResolvedValueOnce({ success: true, remaining: 0, resetTime: Date.now() + 300000 })
            .mockResolvedValueOnce({ success: true, remaining: 2, resetTime: Date.now() + 3600000 })
            .mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 3600000 });

        const res = await callReset({ email: 'user@example.com' });
        expect(res.status).toBe(429);
        expect(afterTasks).toHaveLength(0);
        expect(mockedSendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('returns neutral 200 without scheduling work when per-email 5m or hourly limit is exceeded', async () => {
        mockDbState.selectResult = [{ id: 'user-1', email: 'user@example.com', name: 'User', deactivatedAt: null }];
        mockedRateLimit
            .mockResolvedValueOnce({ success: true, remaining: 4, resetTime: Date.now() + 60000 })
            .mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 300000 });

        const mod = await import('@/app/api/auth/reset-password/route');
        const throttled5m = await mod.POST(makeRequest('http://localhost:3000/api/auth/reset-password', { email: 'user@example.com' }));
        expect(throttled5m.status).toBe(200);
        await expect(throttled5m.json()).resolves.toEqual({ message: 'ตรวจสอบคำขอแล้ว', retryAfterSeconds: 300 });
        expect(afterTasks).toHaveLength(0);
        expect(mockedSendPasswordResetEmail).not.toHaveBeenCalled();

        mockedRateLimit
            .mockResolvedValueOnce({ success: true, remaining: 4, resetTime: Date.now() + 60000 })
            .mockResolvedValueOnce({ success: true, remaining: 0, resetTime: Date.now() + 300000 })
            .mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 3600000 });

        const throttledHour = await mod.POST(makeRequest('http://localhost:3000/api/auth/reset-password', { email: 'user@example.com' }));
        expect(throttledHour.status).toBe(200);
        await expect(throttledHour.json()).resolves.toEqual({ message: 'ตรวจสอบคำขอแล้ว', retryAfterSeconds: 300 });
        expect(afterTasks).toHaveLength(0);
        expect(mockedSendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('fails closed with 503 if per-email rate limiting is unavailable', async () => {
        mockedRateLimit
            .mockResolvedValueOnce({ success: true, remaining: 4, resetTime: Date.now() + 60000 })
            .mockRejectedValueOnce(new Error('db unavailable'));

        const res = await callReset({ email: 'user@example.com' });
        expect(res.status).toBe(503);
        expect(afterTasks).toHaveLength(0);
        expect(mockedSendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('should return 429 when rate limited', async () => {
        mockedRateLimit.mockResolvedValue({ success: false, remaining: 0, resetTime: Date.now() + 60000 });
        const res = await callReset({ email: 'user@example.com' });
        expect(res.status).toBe(429);
    });
});

// ============================================================
// RESET PASSWORD CONFIRM TESTS
// ============================================================
describe('POST /api/auth/reset-password/confirm', () => {
    const VALID_TOKEN = 'a'.repeat(64);
    const UNKNOWN_TOKEN = 'b'.repeat(64);

    beforeEach(() => {
        vi.clearAllMocks();
        mockedBcrypt.verifyPassword.mockReset();
        mockedBcrypt.hashNewPassword.mockReset().mockResolvedValue('$argon2id$test-hash');
        mockDbState.selectResult = [];
        mockDbState.insertCalled = false;
        mockDbState.updateSet = null;
        mockDbState.updateWhere = null;
        mockDbState.updateWhereArgs = [];
        mockDbState.updateAffectedRows = 1;
        mockDbState.deleteCalled = false;
        mockDbState.batchCalled = false;
        mockDbState.batchError = null;
        mockedRateLimit.mockReset().mockResolvedValue({ success: true, remaining: 10, resetTime: Date.now() + 60000 });
    });

    async function callResetConfirm(body: Record<string, unknown>) {
        const mod = await import('@/app/api/auth/reset-password/confirm/route');
        return mod.POST(makeRequest('http://localhost:3000/api/auth/reset-password/confirm', body));
    }

    it('should reject unknown 64-hex token with invalid_or_expired_link', async () => {
        mockDbState.selectResult = [];
        const res = await callResetConfirm({ token: UNKNOWN_TOKEN, newPassword: 'NewPassphrase123!' });
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.kind).toBe('invalid_or_expired_link');
        expect(data.error).toContain('หมดอายุ');
    });

    it.each(['', 'invalid-token', 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64)])(
        'should reject non-64-hex token %s before DB lookup or hashing',
        async (badToken) => {
            mockDbState.selectResult = [{ id: 'user-1', resetToken: 'hash', resetExpires: new Date(Date.now() + 3600000), deactivatedAt: null }];
            const res = await callResetConfirm({ token: badToken, newPassword: 'NewPassphrase123!' });
            expect(res.status).toBe(400);
            expect(mockDbState.updateSet).toBeNull();
            expect(mockedBcrypt.hashNewPassword).not.toHaveBeenCalled();
        },
    );

    it('should reject malformed JSON with 400', async () => {
        const mod = await import('@/app/api/auth/reset-password/confirm/route');
        const res = await mod.POST(new Request('http://localhost:3000/api/auth/reset-password/confirm', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{',
        }));
        expect(res.status).toBe(400);
    });

    it('should reset password with valid token', async () => {
        mockDbState.selectResult = [{ id: 'user-1', resetToken: VALID_TOKEN, resetExpires: new Date(Date.now() + 3600000), deactivatedAt: null }];
        const res = await callResetConfirm({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' });
        expect(res.status).toBe(200);
        // Verify token is cleared
        expect(mockDbState.updateSet).toHaveProperty('resetToken', null);
        expect(mockDbState.updateSet).toHaveProperty('resetExpires', null);
        expect(mockDbState.updateSet).toHaveProperty('passwordHash');
        expect(mockDbState.updateSet).toHaveProperty('sessionVersion');
        expect(mockDbState.batchCalled).toBe(true);
        expect(mockDbState.deleteCalled).toBe(true);
    });

    it('returns 500 and logs when atomic password reset + session revocation batch fails', async () => {
        const failure = new Error('d1 batch failed');
        mockDbState.selectResult = [{ id: 'user-1', resetToken: VALID_TOKEN, resetExpires: new Date(Date.now() + 3600000), deactivatedAt: null }];
        mockDbState.batchError = failure;

        const res = await callResetConfirm({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' });

        expect(res.status).toBe(500);
        expect(mockedLogError).toHaveBeenCalledWith(failure, { action: 'auth.reset_password.confirm_failed' });
    });

    it('should reject a reset token that loses the conditional consume race', async () => {
        mockDbState.selectResult = [{
            id: 'user-1',
            resetToken: VALID_TOKEN,
            resetExpires: new Date(Date.now() + 3600000),
            deactivatedAt: null,
        }];
        mockDbState.updateAffectedRows = 0;

        const res = await callResetConfirm({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' });

        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.kind).toBe('invalid_or_expired_link');
        expect(data.error).toContain('หมดอายุ');
    });

    it('should reject a pre-issued reset token after the account becomes inactive', async () => {
        mockDbState.selectResult = [{
            id: 'user-1',
            resetToken: VALID_TOKEN,
            resetExpires: new Date(Date.now() + 3600000),
            deactivatedAt: new Date('2026-07-24T00:00:00.000Z'),
        }];

        const res = await callResetConfirm({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' });

        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ kind: 'invalid_or_expired_link' });
        expect(mockDbState.updateSet).toBeNull();
        expect(mockedBcrypt.hashNewPassword).not.toHaveBeenCalled();
    });

    it('should reject weak new password', async () => {
        const res = await callResetConfirm({ token: VALID_TOKEN, newPassword: 'weak' });
        expect(res.status).toBe(400);
    });

    it('should return 429 when rate limited', async () => {
        mockedRateLimit.mockResolvedValue({ success: false, remaining: 0, resetTime: Date.now() + 60000 });
        const res = await callResetConfirm({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' });
        expect(res.status).toBe(429);
    });

    it('should log unexpected server errors via structured logError', async () => {
        const failure = new Error('hashing backend unavailable');
        mockDbState.selectResult = [{
            id: 'user-1',
            resetToken: VALID_TOKEN,
            resetExpires: new Date(Date.now() + 3600000),
            deactivatedAt: null,
        }];
        mockedBcrypt.hashNewPassword.mockRejectedValueOnce(failure);

        const res = await callResetConfirm({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' });

        expect(res.status).toBe(500);
        expect(mockedLogError).toHaveBeenCalledWith(failure, { action: 'auth.reset_password.confirm_failed' });
    });
});

// ============================================================
// CHANGE PASSWORD TESTS
// ============================================================
describe('POST /api/auth/change-password', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockedBcrypt.verifyPassword.mockReset();
        mockedBcrypt.hashNewPassword.mockReset().mockResolvedValue('$argon2id$test-hash');
        mockDbState.selectResult = [];
        mockDbState.insertCalled = false;
        mockDbState.updateSet = null;
        mockDbState.updateWhere = null;
        mockDbState.updateAffectedRows = 1;
        mockDbState.deleteCalled = false;
        mockDbState.batchCalled = false;
        mockDbState.batchError = null;
        mockedRateLimit.mockReset().mockResolvedValue({ success: true, remaining: 10, resetTime: Date.now() + 60000 });
    });

    async function callChangePassword(body: Record<string, unknown>) {
        const mod = await import('@/app/api/auth/change-password/route');
        return mod.POST(makeRequest('http://localhost:3000/api/auth/change-password', body));
    }

    it('should return 401 for unauthenticated user', async () => {
        mockedAuth.mockResolvedValue(null as never);
        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(401);
    });

    it('should reject if current password is wrong', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing' }];
        mockedBcrypt.verifyPassword.mockResolvedValueOnce(false as never); // current password wrong

        const res = await callChangePassword({ currentPassword: 'Wrong1234', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.error).toContain('ไม่ถูกต้อง');
    });

    it('should reject identical current and new password without calling verifyPassword', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing', deactivatedAt: null }];

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'Old passphrase 1234!' });
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.error).toContain('ไม่เหมือนรหัสผ่านเดิม');
        expect(mockedBcrypt.verifyPassword).not.toHaveBeenCalled();
        expect(mockedBcrypt.hashNewPassword).not.toHaveBeenCalled();
    });

    it('should reject NFC-equivalent Unicode current and new passwords without calling verifyPassword', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$pbkdf2-sha256$i=100000$salt$hash', deactivatedAt: null }];

        const res = await callChangePassword({
            currentPassword: 'e\u0301'.repeat(12),
            newPassword: 'é'.repeat(12),
        });
        expect(res.status).toBe(400);
        expect(mockedBcrypt.verifyPassword).not.toHaveBeenCalled();
        expect(mockedBcrypt.hashNewPassword).not.toHaveBeenCalled();
    });

    it('should skip redundant second verifyPassword call for non-bcrypt hashes (PBKDF2 / Argon2id)', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$salt$hash', deactivatedAt: null }];
        mockedBcrypt.verifyPassword.mockResolvedValueOnce(true as never);

        const res = await callChangePassword({
            currentPassword: 'Old passphrase 1234!',
            newPassword: 'Brand new passphrase 5678!',
        });
        expect(res.status).toBe(200);
        expect(mockedBcrypt.verifyPassword).toHaveBeenCalledTimes(1);
    });

    it('should reject if new password matches existing password hash even when raw strings differ', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing', deactivatedAt: null }];
        mockedBcrypt.verifyPassword
            .mockResolvedValueOnce(true as never)  // current password correct
            .mockResolvedValueOnce(true as never);  // new password equivalent to old hash

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'Old passphrase 1234! (legacy suffix)' });
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.error).toContain('ไม่เหมือนรหัสผ่านเดิม');
    });

    it('screens newPassword before verifying currentPassword to prevent a non-destructive oracle', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing', deactivatedAt: null }];
        mockedBcrypt.hashNewPassword.mockRejectedValueOnce(
            new PasswordSecurityError('compromised', 'รหัสผ่านนี้พบในข้อมูลรั่วไหล กรุณาเลือกรหัสผ่านอื่น')
        );

        const res = await callChangePassword({ currentPassword: 'GuessCurrent123!', newPassword: 'passwordpassword' });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toContain('รั่วไหล');
        expect(mockedBcrypt.verifyPassword).not.toHaveBeenCalled();
        expect(mockDbState.updateSet).toBeNull();
    });

    it('should change password and clear reset token', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing', deactivatedAt: null }];
        mockedBcrypt.verifyPassword
            .mockResolvedValueOnce(true as never)   // current password correct
            .mockResolvedValueOnce(false as never);  // new password different

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(200);
        // Verify reset token is cleared
        expect(mockDbState.updateSet).toHaveProperty('resetToken', null);
        expect(mockDbState.updateSet).toHaveProperty('resetExpires', null);
        expect(mockDbState.updateSet).toHaveProperty('passwordHash');
        expect(mockDbState.updateSet).toHaveProperty('sessionVersion');
        expect(mockDbState.updateWhere).not.toBeNull();
        expect(new MySqlDialect().sqlToQuery(mockDbState.updateWhere!).sql).toContain('`users`.`deactivated_at` is null');
        expect(mockedRateLimit).toHaveBeenCalledWith({
            namespace: 'change-pw-account',
            identifier: 'user-1',
            maxRequests: 10,
            windowMs: 15 * 60_000,
        });
    });

    it('should return 409 when conditional update loses race (e.g. concurrent deactivation)', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing', deactivatedAt: null }];
        mockDbState.updateAffectedRows = 0;
        mockedBcrypt.verifyPassword
            .mockResolvedValueOnce(true as never)
            .mockResolvedValueOnce(false as never);

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(409);
    });

    it('should return 429 when per-account rate limit is exceeded even if per-IP limit succeeds', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockedRateLimit
            .mockResolvedValueOnce({ success: true, remaining: 4, resetTime: Date.now() + 60000 })
            .mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 900000 });

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(429);
        expect(mockedRateLimit).toHaveBeenNthCalledWith(2, {
            namespace: 'change-pw-account',
            identifier: 'user-1',
            maxRequests: 10,
            windowMs: 15 * 60_000,
        });
    });

    it('should return 503 when per-account rate limiter is unavailable', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockedRateLimit
            .mockResolvedValueOnce({ success: true, remaining: 4, resetTime: Date.now() + 60000 })
            .mockRejectedValueOnce(new Error('db unavailable'));

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(503);
    });

    it('should return 400 on malformed JSON body', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        const mod = await import('@/app/api/auth/change-password/route');
        const res = await mod.POST(new Request('http://localhost:3000/api/auth/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{not-json',
        }));

        expect(res.status).toBe(400);
        expect(mockedLogError).not.toHaveBeenCalled();
    });

    it('should reject a deactivated account with 409 without updating credentials', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{
            id: 'user-1',
            passwordHash: '$2a$12$existing',
            deactivatedAt: new Date('2026-07-24T00:00:00.000Z'),
        }];

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(409);
        expect(mockedBcrypt.hashNewPassword).not.toHaveBeenCalled();
        expect(mockedBcrypt.verifyPassword).not.toHaveBeenCalled();
        expect(mockDbState.updateSet).toBeNull();
    });

    it('should log unexpected server errors via structured logError', async () => {
        const failure = new Error('hashing backend unavailable');
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing', deactivatedAt: null }];
        mockedBcrypt.hashNewPassword.mockRejectedValueOnce(failure);

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(500);
        expect(mockedLogError).toHaveBeenCalledWith(failure, { action: 'auth.change_password.handler_failed' });
    });

    it('should reject OAuth user (no passwordHash)', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: null }];

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.error).toContain('Google');
    });

    it('should reject weak new password', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'weak' });
        expect(res.status).toBe(400);
    });

    it('should return 429 when rate limited', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockedRateLimit.mockResolvedValue({ success: false, remaining: 0, resetTime: Date.now() + 60000 });
        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });
        expect(res.status).toBe(429);
    });

    it('atomically updates password and revokes auth sessions via db.batch', async () => {
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing', deactivatedAt: null }];
        mockedBcrypt.verifyPassword
            .mockResolvedValueOnce(true as never)
            .mockResolvedValueOnce(false as never);

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });

        expect(res.status).toBe(200);
        expect(mockDbState.batchCalled).toBe(true);
        expect(mockDbState.deleteCalled).toBe(true);
    });

    it('returns 500 and logs when atomic password change + session revocation batch fails', async () => {
        const failure = new Error('d1 batch failed');
        mockedAuth.mockResolvedValue({
            user: { id: 'user-1', role: 'student' },
            expires: new Date(Date.now() + 86400000).toISOString(),
        } as never);
        mockDbState.selectResult = [{ id: 'user-1', passwordHash: '$2a$12$existing', deactivatedAt: null }];
        mockedBcrypt.verifyPassword
            .mockResolvedValueOnce(true as never)
            .mockResolvedValueOnce(false as never);
        mockDbState.batchError = failure;

        const res = await callChangePassword({ currentPassword: 'Old passphrase 1234!', newPassword: 'New passphrase 1234!' });

        expect(res.status).toBe(500);
        expect(mockedLogError).toHaveBeenCalledWith(failure, { action: 'auth.change_password.handler_failed' });
    });
});
