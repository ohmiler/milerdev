import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  consumeAuthRateLimit: vi.fn(),
  authRateLimitUnavailableResponse: vi.fn(),
  getClientIP: vi.fn(),
  getClientThrottleKey: vi.fn(),
  rateLimitResponse: vi.fn(),
  sendContactNotification: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@/lib/auth/rate-limit', () => ({
  consumeAuthRateLimit: mocks.consumeAuthRateLimit,
  authRateLimitUnavailableResponse: mocks.authRateLimitUnavailableResponse,
}));

vi.mock('@/lib/security/rate-limit', () => ({
  getClientIP: mocks.getClientIP,
  getClientThrottleKey: mocks.getClientThrottleKey,
  rateLimitResponse: mocks.rateLimitResponse,
}));

vi.mock('@/lib/notifications/email', () => ({
  sendContactNotification: mocks.sendContactNotification,
}));

vi.mock('@/lib/error-handler', () => ({
  logError: mocks.logError,
}));

import { POST } from '@/app/api/contact/route';
import { CONTACT_TOPICS } from '@/lib/content/contact';

function postJson(body: unknown) {
  return POST(
    new Request('http://localhost/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

describe('POST /api/contact', () => {
  const validPayload = () => ({
    name: 'Somchai Dev',
    email: 'somchai@example.com',
    subject: CONTACT_TOPICS[0],
    message: 'สวัสดีครับ ต้องการสอบถามรายละเอียดเพิ่มเติมเกี่ยวกับคอร์สเรียนครับ',
    _honey: '',
    _timestamp: Date.now() - 10_000,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientIP.mockReturnValue('203.0.113.42');
    mocks.getClientThrottleKey.mockReturnValue('203.0.113.42');
    mocks.consumeAuthRateLimit.mockResolvedValue({
      success: true,
      remaining: 2,
      resetTime: Date.now() + 60_000,
    });
    mocks.authRateLimitUnavailableResponse.mockReturnValue(
      new Response(JSON.stringify({ error: 'Service temporarily unavailable.' }), {
        status: 503,
        headers: { 'Retry-After': '60' },
      }),
    );
    mocks.rateLimitResponse.mockReturnValue(
      new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 }),
    );
    mocks.sendContactNotification.mockResolvedValue(true);
  });

  it('returns 400 on malformed JSON without logging an internal server error', async () => {
    const res = await POST(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      }),
    );

    expect(res.status).toBe(400);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it.each([
    ['CR/LF injected subject', { subject: `${CONTACT_TOPICS[0]}\r\nBcc: attacker@evil.example` }],
    ['newline injected subject', { subject: 'การชำระเงิน\nInjected' }],
    ['subject outside CONTACT_TOPICS', { subject: 'Arbitrary Custom Subject' }],
    ['unknown extra field', { extraField: 'nope' }],
    ['too short name', { name: 'A' }],
    ['invalid email', { email: 'not-an-email' }],
    ['too short message', { message: 'short' }],
  ])('rejects %s with 400', async (_label, override) => {
    const res = await postJson({ ...validPayload(), ...override });

    expect(res.status).toBe(400);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
  });

  it('accepts valid CONTACT_TOPICS submission, enforces durable IP + global limits, and sends notification', async () => {
    const res = await postJson(validPayload());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true });
    expect(mocks.consumeAuthRateLimit).toHaveBeenNthCalledWith(1, {
      namespace: 'contact',
      identifier: '203.0.113.42',
      maxRequests: 3,
      windowMs: 10 * 60 * 1000,
    });
    expect(mocks.consumeAuthRateLimit).toHaveBeenNthCalledWith(2, {
      namespace: 'contact-global',
      identifier: 'all',
      maxRequests: 30,
      windowMs: 60 * 60 * 1000,
    });
    expect(mocks.sendContactNotification).toHaveBeenCalledWith({
      name: 'Somchai Dev',
      email: 'somchai@example.com',
      subject: CONTACT_TOPICS[0],
      message: 'สวัสดีครับ ต้องการสอบถามรายละเอียดเพิ่มเติมเกี่ยวกับคอร์สเรียนครับ',
      clientIP: '203.0.113.42',
    });
  });

  it('accepts valid submissions when _timestamp is omitted', async () => {
    const payload = validPayload();
    const { _timestamp: _omitted, ...withoutTimestamp } = payload;
    void _omitted;

    const res = await postJson(withoutTimestamp);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(mocks.sendContactNotification).toHaveBeenCalledTimes(1);
  });

  it('silently drops a message that filled the hidden field, without using the global quota', async () => {
    const res = await postJson({ ...validPayload(), _honey: 'https://spam.example' });

    expect(res.status).toBe(200);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
    expect(mocks.consumeAuthRateLimit).toHaveBeenCalledTimes(1);
  });

  it('does not send a message that came within 3 seconds, and does not claim that it was sent', async () => {
    const res = await postJson({ ...validPayload(), _timestamp: Date.now() - 500 });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.stringContaining('ส่งอีกครั้ง') });
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
    expect(mocks.consumeAuthRateLimit).toHaveBeenCalledTimes(1);
  });

  it('sends the message of a visitor whose clock runs ahead of the server', async () => {
    const res = await postJson({ ...validPayload(), _timestamp: Date.now() + 5 * 60_000 });

    expect(res.status).toBe(200);
    expect(mocks.sendContactNotification).toHaveBeenCalledTimes(1);
  });

  it('answers 503 with another way to reach the team when the email could not be sent', async () => {
    mocks.sendContactNotification.mockResolvedValue(false);

    const res = await postJson(validPayload());

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.success).toBeUndefined();
    expect(body.error).toContain('ส่งข้อความไม่ได้');
  });

  it('returns 429 when per-IP durable rate limit is exceeded', async () => {
    mocks.consumeAuthRateLimit.mockResolvedValueOnce({
      success: false,
      remaining: 0,
      resetTime: Date.now() + 60_000,
    });

    const res = await postJson(validPayload());

    expect(res.status).toBe(429);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
  });

  it('returns 429 when global circuit breaker is exceeded', async () => {
    mocks.consumeAuthRateLimit
      .mockResolvedValueOnce({ success: true, remaining: 2, resetTime: Date.now() + 60_000 })
      .mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 600_000 });

    const res = await postJson(validPayload());

    expect(res.status).toBe(429);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
  });

  it('fails closed with 503 when durable rate limiter is unavailable', async () => {
    mocks.consumeAuthRateLimit.mockRejectedValueOnce(new Error('Auth rate limiter unavailable'));

    const ipUnavailableRes = await postJson(validPayload());
    expect(ipUnavailableRes.status).toBe(503);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();

    mocks.consumeAuthRateLimit
      .mockResolvedValueOnce({ success: true, remaining: 2, resetTime: Date.now() + 60_000 })
      .mockRejectedValueOnce(new Error('Auth rate limiter unavailable'));

    const globalUnavailableRes = await postJson(validPayload());
    expect(globalUnavailableRes.status).toBe(503);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
  });
});
