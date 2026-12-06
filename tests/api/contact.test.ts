import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  getClientThrottleKey: vi.fn(),
  rateLimitResponse: vi.fn(),
  sendContactNotification: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@/lib/security/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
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
    mocks.checkRateLimit.mockReturnValue({ success: true, resetTime: Date.now() + 60_000 });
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

  it('accepts valid CONTACT_TOPICS submission and sends notification', async () => {
    const res = await postJson(validPayload());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true });
    expect(mocks.sendContactNotification).toHaveBeenCalledWith({
      name: 'Somchai Dev',
      email: 'somchai@example.com',
      subject: CONTACT_TOPICS[0],
      message: 'สวัสดีครับ ต้องการสอบถามรายละเอียดเพิ่มเติมเกี่ยวกับคอร์สเรียนครับ',
      clientIP: '203.0.113.42',
    });
  });

  it('silently drops honeypot and sub-3-second bot submissions without sending email', async () => {
    const honeyRes = await postJson({ ...validPayload(), _honey: 'https://spam.example' });
    expect(honeyRes.status).toBe(200);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();

    const fastRes = await postJson({ ...validPayload(), _timestamp: Date.now() - 500 });
    expect(fastRes.status).toBe(200);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
  });

  it('returns 429 when rate limited', async () => {
    mocks.checkRateLimit.mockReturnValueOnce({ success: false, resetTime: Date.now() + 60_000 });

    const res = await postJson(validPayload());

    expect(res.status).toBe(429);
    expect(mocks.sendContactNotification).not.toHaveBeenCalled();
  });
});
