import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ request: vi.fn(), complete: vi.fn(), limit: vi.fn(), logError: vi.fn() }));
// The register route answers first and requests the registration in after(); queue that work.
const afterTasks = vi.hoisted(() => [] as Array<() => unknown>);
vi.mock('next/server', async (importOriginal) => ({
    ...(await importOriginal<typeof import('next/server')>()),
    after: (task: () => unknown) => { afterTasks.push(task); },
}));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError, logEvent: vi.fn() }));
async function runAfterTasks() {
    for (const task of afterTasks.splice(0)) await task();
}
vi.mock('@/lib/auth/email-registration', () => ({
    requestEmailRegistration: mocks.request, completeEmailRegistration: mocks.complete,
    REGISTRATION_ACCEPTED: { message: 'ตรวจสอบคำขอแล้ว', retryAfterSeconds: 60 },
}));
vi.mock('@/lib/auth/rate-limit', () => ({
    consumeAuthRateLimit: mocks.limit,
    authRateLimitUnavailableResponse: () => new Response(null, { status: 503 }),
}));
import { POST as requestRegistration } from '@/app/api/auth/register/route';
import { POST as confirmRegistration } from '@/app/api/auth/register/confirm/route';

const request = (body: unknown) => new Request('http://localhost/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const valid = { token: 'a'.repeat(64), name: 'Mailbox Owner', password: 'OwnerPassword1!' };
beforeEach(() => {
    vi.clearAllMocks();
    afterTasks.length = 0;
    mocks.limit.mockResolvedValue({ success: true, resetTime: Date.now() + 60000 });
    mocks.request.mockResolvedValue(undefined);
    mocks.complete.mockResolvedValue({ loginHref: '/login?callbackUrl=%2Fcourses', returnTo: '/courses', email: 'owner@example.test' });
});
describe('email registration HTTP boundary', () => {
    it('requests verification without using an unverified password or role', async () => {
        const response = await requestRegistration(request({ email: ' NEW@Example.Test ', password: 'AttackerPass1', role: 'admin', callbackUrl: '/courses' }));
        expect(response.status).toBe(200);
        await runAfterTasks();
        expect(mocks.request).toHaveBeenCalledWith('new@example.test', '/courses');
        expect(mocks.complete).not.toHaveBeenCalled();
        expect(await response.json()).toEqual({ message: 'ตรวจสอบคำขอแล้ว', retryAfterSeconds: 60 });
        expect(mocks.limit.mock.calls[3][0].identifier).not.toContain('@');
        expect(mocks.limit).toHaveBeenCalledTimes(6);
        expect(mocks.limit).toHaveBeenNthCalledWith(2, expect.objectContaining({ namespace: 'register-ip-hour', maxRequests: 15 }));
        expect(mocks.limit).toHaveBeenNthCalledWith(3, expect.objectContaining({ namespace: 'register-ip-day', maxRequests: 50 }));
        expect(mocks.limit).toHaveBeenNthCalledWith(6, expect.objectContaining({ namespace: 'register-global-hour', identifier: 'all', maxRequests: 120 }));
    });
    it('answers before the registration work runs, so its time does not depend on the account', async () => {
        // A request that never finishes stands in for a slow email provider.
        mocks.request.mockReturnValue(new Promise(() => {}));

        const response = await requestRegistration(request({ email: 'new@example.test' }));

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ message: 'ตรวจสอบคำขอแล้ว', retryAfterSeconds: 60 });
        expect(mocks.request).not.toHaveBeenCalled();
        expect(afterTasks).toHaveLength(1);
    });

    it('logs a failed registration request without changing the answer', async () => {
        mocks.request.mockRejectedValue(new Error('provider down'));

        const response = await requestRegistration(request({ email: 'new@example.test' }));
        await runAfterTasks();

        expect(response.status).toBe(200);
        expect(mocks.logError).toHaveBeenCalledWith(expect.any(Error), { action: 'auth.registration.request_failed' });
    });

    it('returns the same neutral contract for email throttling without sending again', async () => {
        mocks.limit
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: false });
        const response = await requestRegistration(request({ email: 'new@example.test' }));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ message: 'ตรวจสอบคำขอแล้ว', retryAfterSeconds: 60 });
        expect(mocks.request).not.toHaveBeenCalled();
    });

    it('rejects requests with 429 when global registration circuit breaker trips', async () => {
        mocks.limit
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: false, resetTime: Date.now() + 60_000 });
        const response = await requestRegistration(request({ email: 'new@example.test' }));
        expect(response.status).toBe(429);
        expect(mocks.request).not.toHaveBeenCalled();
    });
    it.each([requestRegistration, confirmRegistration])('fails closed if rate limiting is unavailable', async (handler) => {
        mocks.limit.mockRejectedValue(new Error('private'));
        expect((await handler(request(valid))).status).toBe(503);
        expect(mocks.request).not.toHaveBeenCalled(); expect(mocks.complete).not.toHaveBeenCalled();
    });
    it.each([requestRegistration, confirmRegistration])('rejects IP throttling', async (handler) => {
        mocks.limit.mockResolvedValue({ success: false, resetTime: Date.now() + 60000 });
        expect((await handler(request(valid))).status).toBe(429);
    });
    it.each(['invalid', '', 'a'.repeat(260) + '@example.test'])('rejects invalid email %s', async (email) => {
        expect((await requestRegistration(request({ email }))).status).toBe(400);
        expect(mocks.request).not.toHaveBeenCalled();
    });
    it.each([{ ...valid, token: 'bad' }, { ...valid, name: 'x' }, { ...valid, password: 'weak' }, { ...valid, password: 'A1' + 'a'.repeat(128) }])('rejects invalid confirmation', async (body) => {
        expect((await confirmRegistration(request(body))).status).toBe(400);
        expect(mocks.complete).not.toHaveBeenCalled();
    });
    it('uses token-bound email/return destination rather than body email or role', async () => {
        const response = await confirmRegistration(request({ ...valid, email: 'other@example.test', role: 'admin', callbackUrl: 'https://evil.test' }));
        expect(response.status).toBe(200);
        expect(mocks.complete).toHaveBeenCalledWith(valid.token, valid.name, valid.password);
        const body = await response.json();
        expect(body.loginHref).toBe('/login?callbackUrl=%2Fcourses');
        // The form signs in through credentials with the token-bound email, never the one in the body.
        expect(body.email).toBe('owner@example.test');
        expect(body.returnTo).toBe('/courses');
        // Confirmation itself still opens no session.
        expect(response.headers.get('set-cookie')).toBeNull();
    });
    it('rejects used/expired/colliding tokens', async () => {
        mocks.complete.mockResolvedValue(null);
        const response = await confirmRegistration(request(valid));
        expect(response.status).toBe(400);
        expect((await response.json()).kind).toBe('invalid_or_expired_link');
    });
    it.each([requestRegistration, confirmRegistration])('rejects malformed JSON', async (handler) => {
        expect((await handler(new Request('http://localhost', { method: 'POST', body: '{' }))).status).toBe(400);
    });
});
