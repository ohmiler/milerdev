import { afterEach, describe, expect, it, vi } from 'vitest';

const sentryMocks = vi.hoisted(() => ({
    captureException: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
    captureException: sentryMocks.captureException,
}));

import { logError, logEvent } from '@/lib/error-handler';

describe('safe server logging', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        sentryMocks.captureException.mockReset();
    });

    it('redacts error details and context from production logs', () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SENTRY_DSN', '');
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const error = new Error('customer@example.com token=secret payment=pay-1');
        error.name = 'Provider Error';

        logError(error, { action: 'email.send.failed' });

        expect(consoleError).toHaveBeenCalledOnce();
        const output = String(consoleError.mock.calls[0][0]);
        expect(JSON.parse(output)).toMatchObject({
            level: 'error',
            event: 'email.send.failed',
            errorType: 'Error',
        });
        expect(output).not.toContain('customer@example.com');
        expect(output).not.toContain('token=secret');
        expect(output).not.toContain('pay-1');
        expect(output).not.toContain('stack');
        expect(output).not.toContain('message');
        expect(sentryMocks.captureException).not.toHaveBeenCalled();
    });

    it('includes whitelisted errorCode and valid requestId, ignores unsafe values, and forwards to Sentry only when SENTRY_DSN is set', () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SENTRY_DSN', 'https://abc@o1.ingest.sentry.io/1');
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        const driverErr = Object.assign(new Error('deadlock details'), { code: 'ER_LOCK_DEADLOCK' });
        const wrapped = new Error('query failed', { cause: driverErr });

        logError(wrapped, { action: 'commerce.payment.failed', requestId: 'req-12345678' });

        const parsed = JSON.parse(String(consoleError.mock.calls[0][0]));
        expect(parsed).toMatchObject({
            level: 'error',
            event: 'commerce.payment.failed',
            errorType: 'Error',
            errorCode: 'ER_LOCK_DEADLOCK',
            requestId: 'req-12345678',
        });
        expect(sentryMocks.captureException).toHaveBeenCalledWith(wrapped, {
            tags: {
                action: 'commerce.payment.failed',
                errorCode: 'ER_LOCK_DEADLOCK',
                requestId: 'req-12345678',
            },
        });

        // Non-whitelisted code or malformed requestId must never be emitted
        const unsafe = Object.assign(new Error('bad'), { code: 'customer@example.com' });
        logError(unsafe, { action: 'app.failed', requestId: 'bad id with spaces!' });
        const second = JSON.parse(String(consoleError.mock.calls[1][0]));
        expect(second.errorCode).toBeUndefined();
        expect(second.requestId).toBeUndefined();
    });

    it('keeps development diagnostics without arbitrary context', () => {
        vi.stubEnv('NODE_ENV', 'development');
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const error = new Error('diagnostic detail');

        logError(error, { action: 'application.failed' });

        const output = consoleError.mock.calls.map((call) => call.join(' ')).join(' ');
        expect(output).toContain('diagnostic detail');
        expect(output).toContain('application.failed');
    });

    it('rejects dynamic operational event labels', () => {
        const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);

        logEvent('payment fulfilled for customer@example.com');

        const output = String(consoleLog.mock.calls[0][0]);
        expect(JSON.parse(output)).toMatchObject({
            level: 'info',
            event: 'application.event',
        });
        expect(output).not.toContain('customer@example.com');
    });
});