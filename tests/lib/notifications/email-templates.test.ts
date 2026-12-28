import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';

const mocks = vi.hoisted(() => ({
    resendSend: vi.fn(),
    logError: vi.fn(),
    logEvent: vi.fn(),
}));

vi.mock('resend', () => ({
    Resend: vi.fn().mockImplementation(function () {
        return { emails: { send: mocks.resendSend } };
    }),
}));

vi.mock('@/lib/error-handler', () => ({
    logError: mocks.logError,
    logEvent: mocks.logEvent,
}));

const originalResendKey = process.env.RESEND_API_KEY;

describe('Design System v2 transactional email templates', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
        process.env.RESEND_API_KEY = 're_test_key';
        mocks.resendSend.mockResolvedValue({ data: { id: 'msg_1' }, error: null });
    });

    afterEach(() => {
        if (originalResendKey === undefined) delete process.env.RESEND_API_KEY;
        else process.env.RESEND_API_KEY = originalResendKey;
    });

    it('uses MilerDev v2 palette with preheader and plain-text across all 6 templates', async () => {
        const email = await import('@/lib/notifications/email');

        await email.sendPaymentConfirmation({
            email: 'buyer@example.test',
            name: 'สมชาย',
            courseName: 'HTML & CSS Masterful',
            amount: 1290,
            paymentId: 'pay_123',
        });
        await email.sendEnrollmentEmail({
            email: 'buyer@example.test',
            name: 'สมชาย',
            courseName: 'HTML & CSS Masterful',
            courseSlug: 'html-css',
        });
        await email.sendCertificateEmail({
            email: 'buyer@example.test',
            name: 'สมชาย',
            courseName: 'HTML & CSS Masterful',
            certificateCode: 'CERT-9999',
        });
        await email.sendRegistrationVerificationEmail({
            email: 'new@example.test',
            token: 'b'.repeat(64),
            returnTo: resolveSafeAuthReturn('/courses').pathname,
        });
        await email.sendPasswordResetEmail({
            email: 'buyer@example.test',
            name: 'สมชาย',
            resetToken: 'reset-tok',
            returnTo: resolveSafeAuthReturn('/dashboard').pathname,
        });
        await email.sendContactNotification({
            name: 'ผู้สนใจ',
            email: 'visitor@example.test',
            subject: 'สอบถามคอร์ส',
            message: 'สนใจเรียนคอร์ส React ครับ',
            clientIP: '203.0.113.5',
        });

        expect(mocks.resendSend).toHaveBeenCalledTimes(6);

        for (const [payload] of mocks.resendSend.mock.calls) {
            const html = payload.html as string;
            const text = payload.text as string;

            // Header in the brand black with the cyan rule (docs/design/system.md)
            expect(html).toContain('#05070b');
            expect(html).toContain('#00abff');
            // Retired navy, pre-v2 blue and random certificate purple must not return
            expect(html).not.toContain('#0b1526');
            expect(html).not.toContain('#2563eb');
            expect(html).not.toContain('#7c3aed');
            // Preheader & plain-text fallback
            expect(html).toContain('&zwnj;&nbsp;');
            expect(text.trim().length).toBeGreaterThan(20);
        }
    });

    it('shows a wordmark picture that exists, at its own proportions, and reads as the name with pictures off', async () => {
        const { sendEnrollmentEmail } = await import('@/lib/notifications/email');
        await sendEnrollmentEmail({ email: 'buyer@example.test', name: 'สมชาย', courseName: 'React', courseSlug: 'react' });

        const { html } = mocks.resendSend.mock.calls[0][0] as { html: string };
        const pictures: string[] = html.match(/<img [^>]*>/g) ?? [];
        expect(pictures).toHaveLength(1);
        const attribute = (name: string) => pictures[0]?.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '';
        expect(attribute('alt')).toBe('MilerDev');

        const file = readFileSync(resolve(process.cwd(), `public${new URL(attribute('src')).pathname}`));
        // PNG header: width and height are big-endian at bytes 16 and 20.
        const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
        const shown = { width: Number(attribute('width')), height: Number(attribute('height')) };
        expect(width / height).toBeCloseTo(shown.width / shown.height, 2);
        expect(width).toBeGreaterThanOrEqual(shown.width * 2);
    });

    it('links payment confirmation directly to the printable receipt and formats fractional baht cleanly', async () => {
        const { sendPaymentConfirmation } = await import('@/lib/notifications/email');

        await sendPaymentConfirmation({
            email: 'buyer@example.test',
            name: 'มณี',
            courseName: 'Full-Stack Bundle',
            amount: 2490.5,
            paymentId: 'pay/special?id',
        });

        const payload = mocks.resendSend.mock.calls[0][0] as { html: string; text: string };
        expect(payload.html).toContain('/dashboard/payments/pay%2Fspecial%3Fid');
        expect(payload.html).toContain('฿2,490.50');
        expect(payload.html).toContain('ดูและพิมพ์ใบเสร็จรับเงิน');
        expect(payload.text).toContain('/dashboard/payments/pay%2Fspecial%3Fid');
        expect(payload.text).toContain('฿2,490.50');
    });

    it('renders styled heading and centered CTA on registration verification email', async () => {
        const { sendRegistrationVerificationEmail } = await import('@/lib/notifications/email');

        await sendRegistrationVerificationEmail({
            email: 'new@example.test',
            token: 'c'.repeat(64),
            returnTo: resolveSafeAuthReturn('/courses/react').pathname,
        });

        const payload = mocks.resendSend.mock.calls[0][0] as { html: string; text: string };
        expect(payload.html).toContain('<h2 style=');
        expect(payload.html).toContain('text-align:center');
        expect(payload.html).toContain('#0062cc');
        expect(payload.text).toContain('#token=' + 'c'.repeat(64));
    });

    it('emits password reset link with fragment token in HTML and plain-text templates', async () => {
        const { sendPasswordResetEmail } = await import('@/lib/notifications/email');
        const token = 'd'.repeat(64);

        await sendPasswordResetEmail({
            email: 'buyer@example.test',
            name: 'สมชาย',
            resetToken: token,
            returnTo: resolveSafeAuthReturn('/courses/react').pathname,
        });

        const payload = mocks.resendSend.mock.calls[0][0] as { html: string; text: string };
        expect(payload.html).toContain(`/reset-password?callbackUrl=%2Fcourses%2Freact#token=${token}`);
        expect(payload.text).toContain(`/reset-password?callbackUrl=%2Fcourses%2Freact#token=${token}`);
        expect(payload.html).not.toContain('?token=');
        expect(payload.text).not.toContain('?token=');
    });
});
