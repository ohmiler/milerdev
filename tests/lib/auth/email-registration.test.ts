import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emailRegistrations, users } from '@/lib/db/schema';
const mocks = vi.hoisted(() => ({
    select: vi.fn(), cleanupLimit: vi.fn(), insert: vi.fn(), remove: vi.fn(), values: vi.fn(), transaction: vi.fn(),
    claim: vi.fn(), txInsert: vi.fn(), txValues: vi.fn(), send: vi.fn(), hash: vi.fn(),
}));
vi.mock('@/lib/notifications/email', () => ({ sendRegistrationVerificationEmail: mocks.send }));
vi.mock('@/lib/auth/password-storage', () => ({ hashNewPassword: mocks.hash }));
vi.mock('@/lib/db', () => ({ db: {
    select: () => ({ from: () => ({ where: () => ({ limit: mocks.select, orderBy: () => ({ limit: mocks.cleanupLimit }) }) }) }),
    insert: mocks.insert, delete: mocks.remove, transaction: mocks.transaction,
} }));
import {
    cleanupExpiredEmailRegistrations,
    completeEmailRegistration,
    EXPIRED_REGISTRATION_CLEANUP_BATCH_SIZE,
    EXPIRED_REGISTRATION_CLEANUP_INTERVAL_MS,
    hashRegistrationToken,
    requestEmailRegistration,
} from '@/lib/auth/email-registration';

beforeEach(() => {
    vi.clearAllMocks();
    mocks.select.mockResolvedValue([]);
    mocks.cleanupLimit.mockResolvedValue([]);
    mocks.insert.mockReturnValue({ values: mocks.values });
    mocks.values.mockReturnValue(Object.assign(Promise.resolve(undefined), { onConflictDoNothing: vi.fn().mockResolvedValue(undefined) }));
    mocks.remove.mockReturnValue({ where: mocks.claim });
    mocks.send.mockResolvedValue(true); mocks.hash.mockResolvedValue('owner-password-hash');
    mocks.claim.mockResolvedValue({ meta: { changes: 1 } });
});
describe('registration ownership boundary', () => {
    it('stores only a token digest and never creates a user before verification', async () => {
        await requestEmailRegistration('owner@example.test', 'https://evil.test');
        const sent = mocks.send.mock.calls[0][0];
        const stored = mocks.values.mock.calls[0][0];
        expect(sent.token).toMatch(/^[a-f0-9]{64}$/);
        expect(stored.tokenHash).toBe(hashRegistrationToken(sent.token));
        expect(stored).not.toHaveProperty('passwordHash');
        expect(stored).not.toHaveProperty('token');
        expect(stored.returnTo).toBe('/dashboard');
        expect(stored.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 60 * 1000);
        expect(mocks.insert).toHaveBeenCalledWith(emailRegistrations);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });
    it.each(['password', 'google', 'inactive'])('leaves existing %s accounts untouched', async () => {
        mocks.select.mockResolvedValue([{ id: 'existing' }]);
        await requestEmailRegistration('owner@example.test', '/courses');
        expect(mocks.insert).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
    });
    it('removes only the newly issued digest when delivery fails', async () => {
        mocks.send.mockResolvedValue(false);
        await requestEmailRegistration('owner@example.test', '/courses');
        expect(mocks.remove).toHaveBeenCalledTimes(2);
        expect(mocks.insert).not.toHaveBeenCalledWith(users);
    });
    it('creates verified student credentials chosen by the token holder after atomic claim', async () => {
        mocks.select.mockResolvedValue([{ tokenHash: 'h', email: 'owner@example.test', returnTo: '/courses', expiresAt: new Date(Date.now() + 60_000) }]);
        const result = await completeEmailRegistration('a'.repeat(64), 'Owner', 'OwnerPassphrase123!');
        // The token-bound email and destination let the form sign the new member in through credentials.
        expect(result).toEqual({ loginHref: '/login?callbackUrl=%2Fcourses', returnTo: '/courses', email: 'owner@example.test' });
        expect(mocks.insert).toHaveBeenCalledWith(users);
        expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({
            email: 'owner@example.test', name: 'Owner', passwordHash: 'owner-password-hash', role: 'student', emailVerifiedAt: expect.any(Date),
        }));
        expect(mocks.hash).toHaveBeenCalledWith('OwnerPassphrase123!');
    });
    it('rejects absent or expired links before hashing a password', async () => {
        expect(await completeEmailRegistration('a'.repeat(64), 'Owner', 'OwnerPassphrase123!')).toBeNull();
        expect(mocks.hash).not.toHaveBeenCalled();
    });
    it('does not create an account when the atomic claim loses', async () => {
        mocks.select.mockResolvedValue([{ tokenHash: 'h', email: 'owner@example.test', returnTo: '/courses', expiresAt: new Date(Date.now() + 60_000) }]);
        mocks.claim.mockResolvedValue({ meta: { changes: 0 } });
        expect(await completeEmailRegistration('a'.repeat(64), 'Owner', 'OwnerPassphrase123!')).toBeNull();
        expect(mocks.insert).not.toHaveBeenCalled();
    });
    it('treats an email collision during commit as invalid, never updating that account', async () => {
        mocks.select.mockResolvedValue([{ tokenHash: 'h', email: 'owner@example.test', returnTo: '/courses', expiresAt: new Date(Date.now() + 60_000) }]);
        mocks.values.mockRejectedValueOnce({ cause: { code: 'SQLITE_CONSTRAINT_UNIQUE' } });
        expect(await completeEmailRegistration('a'.repeat(64), 'Owner', 'OwnerPassphrase123!')).toBeNull();
    });
    it('propagates persistence failure and restores pending registration so the route cannot report success', async () => {
        mocks.select.mockResolvedValue([{ tokenHash: 'h', email: 'owner@example.test', returnTo: '/courses', expiresAt: new Date(Date.now() + 60_000) }]);
        mocks.values.mockRejectedValueOnce(new Error('storage failed'));
        await expect(completeEmailRegistration('a'.repeat(64), 'Owner', 'OwnerPassphrase123!')).rejects.toThrow('storage failed');
    });
    it('bounds periodic expired registration cleanup and uses ordered LIMIT batches', async () => {
        mocks.cleanupLimit.mockResolvedValueOnce([{ tokenHash: 'expired-hash-1' }]);
        mocks.cleanupLimit.mockResolvedValueOnce([]);
        const baseTime = Date.now() + EXPIRED_REGISTRATION_CLEANUP_INTERVAL_MS * 2;
        const firstRun = await cleanupExpiredEmailRegistrations(new Date(baseTime));
        const throttledRun = await cleanupExpiredEmailRegistrations(new Date(baseTime + 60_000));
        const nextWindowRun = await cleanupExpiredEmailRegistrations(
            new Date(baseTime + EXPIRED_REGISTRATION_CLEANUP_INTERVAL_MS),
        );

        expect(firstRun).toBe(true);
        expect(throttledRun).toBe(false);
        expect(nextWindowRun).toBe(true);
        expect(mocks.cleanupLimit).toHaveBeenCalledTimes(2);
        expect(mocks.cleanupLimit).toHaveBeenCalledWith(EXPIRED_REGISTRATION_CLEANUP_BATCH_SIZE);
        expect(mocks.remove).toHaveBeenCalledTimes(1);
    });
    it('does not fail registration when periodic expired-row cleanup fails', async () => {
        mocks.cleanupLimit.mockRejectedValueOnce(new Error('lock wait timeout'));
        await expect(requestEmailRegistration('owner@example.test', '/courses')).resolves.toBeUndefined();
        expect(mocks.send).toHaveBeenCalledTimes(1);
    });
});
