import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const resendSend = vi.hoisted(() => vi.fn());

vi.mock('resend', () => ({
  Resend: class MockResend {
    emails = { send: resendSend };
    constructor(public apiKey: string) {}
  },
}));

vi.mock('@/lib/error-handler', () => ({
  logError: vi.fn(),
  logEvent: vi.fn(),
}));

import {
  sendCertificateEmail,
  sendEnrollmentEmail,
  sendPaymentConfirmation,
} from '@/lib/notifications/email';

describe('lazy runtime env reads in email notifications', () => {
  const originalEnv = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SMTP_FROM: process.env.SMTP_FROM,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    SMTP_LOGO_URL: process.env.SMTP_LOGO_URL,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resendSend.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('picks up runtime env changes after module import for sender, links, and logo URL', async () => {
    process.env.RESEND_API_KEY = 're_runtime_injected_key';
    process.env.SMTP_FROM = 'MilerDev Runtime <hello@runtime.milerdev.test>';
    process.env.NEXT_PUBLIC_APP_URL = 'https://runtime.milerdev.test';
    process.env.SMTP_LOGO_URL = 'https://cdn.runtime.milerdev.test/logo.png';

    const ok = await sendEnrollmentEmail({
      email: 'learner@example.test',
      name: 'Learner',
      courseName: 'Workers Mastery',
      courseSlug: 'workers-mastery',
    });

    expect(ok).toBe(true);
    expect(resendSend).toHaveBeenCalledTimes(1);
    const payload = resendSend.mock.calls[0]?.[0] as { from: string; html: string; text: string };
    expect(payload.from).toBe('MilerDev Runtime <hello@runtime.milerdev.test>');
    expect(payload.html).toContain('https://cdn.runtime.milerdev.test/logo.png');
    expect(payload.html).toContain('https://runtime.milerdev.test/courses/workers-mastery/learn');
    expect(payload.text).toContain('https://runtime.milerdev.test/dashboard');

    // Mutate env again within the same process and verify subsequent calls reflect the new values.
    process.env.NEXT_PUBLIC_APP_URL = 'https://second.milerdev.test';
    delete process.env.SMTP_LOGO_URL;

    await sendPaymentConfirmation({
      email: 'learner@example.test',
      name: 'Learner',
      courseName: 'Workers Mastery',
      amount: 1290,
      paymentId: 'pay-99',
    });
    const secondPayload = resendSend.mock.calls[1]?.[0] as { html: string };
    expect(secondPayload.html).toContain('https://second.milerdev.test/milerdev-logo-transparent.png');
    expect(secondPayload.html).toContain('https://second.milerdev.test/dashboard/payments/pay-99');

    await sendCertificateEmail({
      email: 'learner@example.test',
      name: 'Learner',
      courseName: 'Workers Mastery',
      certificateCode: 'CERT-1234-ABCD',
    });
    const certPayload = resendSend.mock.calls[2]?.[0] as { html: string };
    expect(certPayload.html).toContain('https://second.milerdev.test/certificate/CERT-1234-ABCD');
  });
});
