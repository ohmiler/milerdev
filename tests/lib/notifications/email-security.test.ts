import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    createTransport: vi.fn(),
    sendMail: vi.fn(),
    resendSend: vi.fn(),
    logError: vi.fn(),
    logEvent: vi.fn(),
}));

vi.mock('nodemailer', () => ({
    default: {
        createTransport: mocks.createTransport,
    },
}));

vi.mock('resend', () => ({
    // Constructed with `new`, so the mock needs a function, not an arrow (Vitest 4+).
    Resend: vi.fn().mockImplementation(function () { return { emails: { send: mocks.resendSend } }; }),
}));

vi.mock('@/lib/error-handler', () => ({
    logError: mocks.logError,
    logEvent: mocks.logEvent,
}));

const originalEnv = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
};

describe('email SMTP security boundary', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
        delete process.env.RESEND_API_KEY;
        process.env.SMTP_HOST = 'smtp.example.test';
        process.env.SMTP_PORT = '587';
        process.env.SMTP_SECURE = 'false';
        process.env.SMTP_USER = 'mailer@example.test';
        process.env.SMTP_PASS = 'test-password';
        mocks.sendMail.mockResolvedValue(undefined);
        mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    });

    afterEach(() => {
        for (const [key, value] of Object.entries(originalEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    it('keeps attacker-controlled contact content out of Nodemailer raw and remote-content options', async () => {
        const { sendContactNotification } = await import('@/lib/notifications/email');
        const payload = '<img src="file:///etc/passwd"><script>alert(1)</script>';

        await sendContactNotification({
            name: payload,
            email: 'student@example.test',
            subject: payload,
            message: payload,
            clientIP: '203.0.113.10',
        });

        expect(mocks.createTransport).toHaveBeenCalledWith({
            host: 'smtp.example.test',
            port: 587,
            secure: false,
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 10_000,
            auth: {
                user: 'mailer@example.test',
                pass: 'test-password',
            },
        });

        const message = mocks.sendMail.mock.calls[0]?.[0] as Record<string, unknown>;
        expect(message).not.toHaveProperty('raw');
        expect(message).not.toHaveProperty('attachments');
        expect(message).not.toHaveProperty('alternatives');
        expect(message).not.toHaveProperty('envelope');
        expect(message).not.toHaveProperty('list');
        expect(message).not.toHaveProperty('icalEvent');
        expect(message.html).toContain('&lt;img src=&quot;file:///etc/passwd&quot;&gt;');
        expect(message.html).not.toContain('<script>');
    });

    it('escapes names and course titles in payment, enrollment and certificate emails', async () => {
        const { sendPaymentConfirmation, sendEnrollmentEmail, sendCertificateEmail } = await import('@/lib/notifications/email');
        const payload = '<a href="https://attacker.example">Claim your refund</a>';

        await sendPaymentConfirmation({ email: 'student@example.test', name: payload, courseName: payload, amount: 990, paymentId: 'pay-1' });
        await sendEnrollmentEmail({ email: 'student@example.test', name: payload, courseName: payload, courseSlug: '"><a href="https://attacker.example' });
        await sendCertificateEmail({ email: 'student@example.test', name: payload, courseName: payload, certificateCode: 'CERT-AAAA-BBBB' });

        expect(mocks.sendMail).toHaveBeenCalledTimes(3);
        for (const [message] of mocks.sendMail.mock.calls) {
            expect(message.html).not.toContain('https://attacker.example"');
            expect(message.html).toContain('&lt;a href=&quot;https://attacker.example&quot;&gt;');
        }
    });

    it('preserves the ordinary SMTP fallback behavior', async () => {
        const { sendEnrollmentEmail } = await import('@/lib/notifications/email');

        await expect(sendEnrollmentEmail({
            email: 'student@example.test',
            name: 'Student',
            courseName: 'HTML & CSS',
            courseSlug: 'html-css',
        })).resolves.toBe(true);

        expect(mocks.sendMail).toHaveBeenCalledWith(expect.objectContaining({
            to: 'student@example.test',
            subject: expect.any(String),
            html: expect.any(String),
            text: expect.any(String),
        }));
        expect(mocks.logEvent).toHaveBeenCalledWith('email.smtp.sent');
    });

    it('puts registration tokens in the fragment and sends no chosen password', async () => {
        const { sendRegistrationVerificationEmail } = await import('@/lib/notifications/email');
        const { resolveSafeAuthReturn } = await import('@/lib/auth/safe-auth-return');
        await sendRegistrationVerificationEmail({ email: 'owner@example.test', token: 'a'.repeat(64), returnTo: resolveSafeAuthReturn('/courses').pathname });
        const html = mocks.sendMail.mock.calls[0][0].html;
        expect(html).toContain('#token=' + 'a'.repeat(64));
        expect(html).not.toContain('?token=');
        expect(html).toContain('callbackUrl=%2Fcourses');
    });

    it('puts password reset tokens in the fragment and keeps callbackUrl in the query string', async () => {
        const { sendPasswordResetEmail } = await import('@/lib/notifications/email');
        const { resolveSafeAuthReturn } = await import('@/lib/auth/safe-auth-return');
        const token = 'f'.repeat(64);

        await sendPasswordResetEmail({
            email: 'owner@example.test',
            name: 'Owner',
            resetToken: token,
            returnTo: resolveSafeAuthReturn('/courses/nextjs').pathname,
        });

        const message = mocks.sendMail.mock.calls[0][0] as { html: string; text: string };
        const expectedPath = `/reset-password?callbackUrl=%2Fcourses%2Fnextjs#token=${token}`;
        expect(message.html).toContain(expectedPath);
        expect(message.text).toContain(expectedPath);
        expect(message.html).not.toContain('?token=');
        expect(message.html).not.toContain('&token=');
        expect(message.text).not.toContain('?token=');
        expect(message.text).not.toContain('&token=');
    });

    it('recognizes Resend resolved errors without logging provider payloads', async () => {
        process.env.RESEND_API_KEY = 'test-placeholder';
        mocks.resendSend.mockResolvedValue({ data: null, error: { message: 'private body' } });
        const { sendEnrollmentEmail } = await import('@/lib/notifications/email');
        expect(await sendEnrollmentEmail({
            email: 'owner@example.test',
            name: 'Owner',
            courseName: 'HTML & CSS',
            courseSlug: 'html-css',
        })).toBe(false);
        expect(mocks.logEvent).toHaveBeenCalledWith('email.provider.rejected', 'warn');
        expect(JSON.stringify(mocks.logEvent.mock.calls)).not.toContain('private body');
    });

    it('strips CR/LF characters from email subjects for both SMTP and Resend', async () => {
        const { sendContactNotification } = await import('@/lib/notifications/email');

        await sendContactNotification({
            name: 'Somchai',
            email: 'student@example.test',
            subject: 'การชำระเงิน\r\nBcc: attacker@evil.example\nInjected',
            message: 'Hello MilerDev team',
            clientIP: '203.0.113.10',
        });

        const smtpMessage = mocks.sendMail.mock.calls[0]?.[0] as { subject: string };
        expect(smtpMessage.subject).not.toMatch(/[\r\n]/);
        expect(smtpMessage.subject).toBe('[Contact] การชำระเงิน Bcc: attacker@evil.example Injected');

        vi.resetModules();
        process.env.RESEND_API_KEY = 'test-placeholder';
        mocks.resendSend.mockResolvedValue({ data: { id: 'msg-1' }, error: null });
        const { sendEnrollmentEmail } = await import('@/lib/notifications/email');

        await sendEnrollmentEmail({
            email: 'student@example.test',
            name: 'Somchai',
            courseName: 'Next.js\r\nReply-To: evil@example.com',
            courseSlug: 'nextjs',
        });

        const resendPayload = mocks.resendSend.mock.calls[0]?.[0] as { subject: string };
        expect(resendPayload.subject).not.toMatch(/[\r\n]/);
    });
});
