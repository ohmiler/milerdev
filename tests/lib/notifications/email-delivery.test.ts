import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => ({ logError: vi.fn(), logEvent: vi.fn() }));
vi.mock('@/lib/error-handler', () => log);

import { sendContactNotification, sendPaymentConfirmation } from '@/lib/notifications/email';

// The real Resend client runs here; only the network is replaced.
const fetchMock = vi.fn<typeof fetch>();
const accepted = () => new Response(JSON.stringify({ id: 'email-1' }), { status: 200 });
const refused = (statusCode: number, name: string) => new Response(
  JSON.stringify({ statusCode, name, message: 'private buyer@example.test' }),
  { status: statusCode },
);

const sendReceipt = async () => {
  const result = sendPaymentConfirmation({
    email: 'buyer@example.test',
    name: 'Buyer',
    courseName: 'Next.js',
    amount: 1290,
    paymentId: 'pay-1',
  });
  await vi.runAllTimersAsync();
  return result;
};
const idempotencyKeys = () => fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get('Idempotency-Key'));
const failures = () => log.logEvent.mock.calls.filter(([, level]) => level === 'error').map(([event]) => event);

describe('email delivery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('RESEND_API_KEY', 're_test_placeholder');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([
    ['the connection drops', () => Promise.reject(new TypeError('fetch failed'))],
    ['too many emails go out in the same second', () => Promise.resolve(refused(429, 'rate_limit_exceeded'))],
    ['the provider is down', () => Promise.resolve(refused(500, 'internal_server_error'))],
    ['the provider answers with a page instead of JSON', () => Promise.resolve(new Response('<html>', { status: 502 }))],
  ])('tries once more when %s, as the same email', async (_label, firstAnswer) => {
    fetchMock.mockImplementationOnce(firstAnswer).mockImplementationOnce(async () => accepted());

    await expect(sendReceipt()).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [first, second] = idempotencyKeys();
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    expect(failures()).toEqual([]);
  });

  it('gives each email its own key, so two buyers never share one', async () => {
    fetchMock.mockImplementation(async () => accepted());

    await sendReceipt();
    await sendReceipt();

    const keys = idempotencyKeys();
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });

  it('stops after the second try and logs which email was lost and why', async () => {
    fetchMock.mockImplementation(async () => refused(500, 'internal_server_error'));

    await expect(sendReceipt()).resolves.toBe(false);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(failures()).toEqual(['email.not_sent.payment_confirmation.internal_server_error']);
  });

  it.each([
    [422, 'validation_error'],
    [403, 'invalid_api_key'],
    [429, 'daily_quota_exceeded'],
    [429, 'monthly_quota_exceeded'],
  ])('does not repeat an answer that will not change (%i %s)', async (status, name) => {
    fetchMock.mockImplementation(async () => refused(status, name));

    await expect(sendReceipt()).resolves.toBe(false);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(failures()).toEqual([`email.not_sent.payment_confirmation.${name}`]);
  });

  it('never logs the recipient or what the provider said', async () => {
    fetchMock.mockImplementation(async () => refused(500, 'buyer@example.test'));

    await sendReceipt();

    const logged = JSON.stringify([log.logEvent.mock.calls, log.logError.mock.calls]);
    expect(logged).not.toContain('buyer@example.test');
    expect(logged).not.toContain('private');
    expect(failures()).toEqual(['email.not_sent.payment_confirmation.unknown']);
  });

  it('logs a lost contact message when no provider is set up', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('SMTP_HOST', '');
    vi.stubGlobal('navigator', { userAgent: 'Cloudflare-Workers' });

    await expect(sendContactNotification({
      name: 'Visitor', email: 'visitor@example.test', subject: 'อื่น ๆ', message: 'สวัสดีครับ', clientIP: '203.0.113.10',
    })).resolves.toBe(false);

    expect(failures()).toEqual(['email.not_sent.contact.no_provider']);
  });
});
