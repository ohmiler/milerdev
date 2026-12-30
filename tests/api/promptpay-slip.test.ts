import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/auth/rate-limit', () => ({
  consumeAuthRateLimit: vi.fn(async () => ({ success: true, remaining: 9, resetTime: Date.now() + 60_000 })),
  authRateLimitUnavailableResponse: () => new Response(JSON.stringify({ error: 'Service temporarily unavailable.' }), { status: 503 }),
}));
vi.mock('@/lib/security/rate-limit', () => ({
  getClientThrottleKey: vi.fn(() => '127.0.0.1'),
  rateLimits: { sensitive: { maxRequests: 10, windowMs: 60_000 } },
  rateLimitResponse: vi.fn(() => new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 })),
}));
vi.mock('@/lib/notifications/email', () => ({
  sendEnrollmentEmail: vi.fn(() => Promise.resolve()),
  sendPaymentConfirmation: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn(), logEvent: vi.fn() }));
vi.mock('@/lib/commerce/promptpay-fulfillment', () => ({
  claimPromptPayIntent: vi.fn(),
  fulfillPromptPayIntent: vi.fn(),
  recordSlipRefusal: vi.fn(() => Promise.resolve()),
  releasePromptPayIntent: vi.fn(() => Promise.resolve()),
}));

import { auth } from '@/lib/auth';
import { consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { logError, logEvent } from '@/lib/error-handler';
import {
  claimPromptPayIntent,
  fulfillPromptPayIntent,
  releasePromptPayIntent,
} from '@/lib/commerce/promptpay-fulfillment';
import { PromptPayIntentError } from '@/lib/commerce/promptpay-intent';

const session = {
  user: { id: 'student-1', name: 'Student', email: 'student@example.test' },
};

const VALID_PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const VALID_JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function slipRequest(paymentId?: string, file?: File) {
  const formData = new FormData();
  formData.append(
    'slip',
    file ?? new File([VALID_PNG_BYTES], 'slip.png', { type: 'image/png' }),
  );
  if (paymentId) formData.append('paymentId', paymentId);
  return new Request('http://localhost/api/slip/verify', { method: 'POST', body: formData });
}

const HOUR = 60 * 60 * 1000;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000);

function claimed(paymentId = 'payment-1', createdAt = minutesAgo(5), amount = 990) {
  vi.mocked(claimPromptPayIntent).mockResolvedValue({
    status: 'claimed',
    amount,
    payment: { id: paymentId, createdAt },
  } as never);
}

// A fresh Response per call: a body can be read only once.
function slipOk(body: unknown) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body)));
}

const paidNow = (overrides: Record<string, unknown> = {}) => ({
  success: true,
  data: { amount: 990, transRef: 'ref-1', transTimestamp: minutesAgo(1).toISOString(), ...overrides },
});

const savedDigitsEnv = process.env.SLIPOK_EXPECTED_RECEIVER_DIGITS;
const savedNameEnv = process.env.SLIPOK_EXPECTED_RECEIVER_NAME;

function restoreReceiverEnv() {
  if (savedDigitsEnv === undefined) delete process.env.SLIPOK_EXPECTED_RECEIVER_DIGITS;
  else process.env.SLIPOK_EXPECTED_RECEIVER_DIGITS = savedDigitsEnv;
  if (savedNameEnv === undefined) delete process.env.SLIPOK_EXPECTED_RECEIVER_NAME;
  else process.env.SLIPOK_EXPECTED_RECEIVER_NAME = savedNameEnv;
}

describe('PromptPay slip verification boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.SLIPOK_EXPECTED_RECEIVER_DIGITS;
    delete process.env.SLIPOK_EXPECTED_RECEIVER_NAME;
    vi.mocked(auth).mockResolvedValue(session as never);
  });

  afterEach(() => {
    restoreReceiverEnv();
  });

  it('requires paymentId and never accepts a client amount or target as authority', async () => {
    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest());

    expect(response.status).toBe(400);
    expect(claimPromptPayIntent).not.toHaveBeenCalled();
  });

  it('rejects a spoofed slip whose magic bytes do not match its declared MIME type before claiming or calling SlipOK', async () => {
    const provider = vi.spyOn(globalThis, 'fetch');
    const { POST } = await import('@/app/api/slip/verify/route');

    const htmlSpoof = new File(['<html><script>alert(1)</script></html>'], 'slip.png', { type: 'image/png' });
    const res1 = await POST(slipRequest('payment-1', htmlSpoof));
    expect(res1.status).toBe(400);

    const mismatchedMime = new File([VALID_JPEG_BYTES], 'slip.png', { type: 'image/png' });
    const res2 = await POST(slipRequest('payment-1', mismatchedMime));
    expect(res2.status).toBe(400);

    expect(claimPromptPayIntent).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it('rejects a foreign intent before calling SlipOK', async () => {
    vi.mocked(claimPromptPayIntent).mockRejectedValue(
      new PromptPayIntentError('PAYMENT_OWNER_MISMATCH'),
    );
    const provider = vi.spyOn(globalThis, 'fetch');
    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-foreign'));

    expect(response.status).toBe(404);
    expect(provider).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it('uses the immutable intent amount and fulfills exactly that claimed payment', async () => {
    claimed();
    vi.mocked(fulfillPromptPayIntent).mockResolvedValue({
      status: 'fulfilled',
      payment: { id: 'payment-1', amount: '990.00' },
      enrolledCount: 1,
      emailDetails: null,
    } as never);
    const provider = slipOk(paidNow());

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(200);
    const providerBody = provider.mock.calls[0]?.[1]?.body as FormData;
    expect(providerBody.get('amount')).toBe('990');
    // log=true is what makes SlipOK check the receiver account and reject repeated slips.
    expect(providerBody.get('log')).toBe('true');
    expect(fulfillPromptPayIntent).toHaveBeenCalledWith({
      paymentId: 'payment-1',
      userId: 'student-1',
      promptpayTransRef: 'ref-1',
    });
    provider.mockRestore();
  });

  it('matches decimal satang amounts exactly and rejects both underpayment and overpayment', async () => {
    claimed('payment-1', minutesAgo(5), 490.25);
    vi.mocked(fulfillPromptPayIntent).mockResolvedValue({
      status: 'fulfilled',
      payment: { id: 'payment-1', amount: '490.25' },
      enrolledCount: 1,
      emailDetails: null,
    } as never);

    const { POST } = await import('@/app/api/slip/verify/route');

    // Underpayment by 1 satang
    let provider = slipOk(paidNow({ amount: 490.24 }));
    let response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(400);
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();

    vi.mocked(releasePromptPayIntent).mockClear();

    // Overpayment by 1 satang (and large overpayment)
    provider = slipOk(paidNow({ amount: 490.26 }));
    response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(400);
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();

    vi.mocked(releasePromptPayIntent).mockClear();

    provider = slipOk(paidNow({ amount: 1990 }));
    response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(400);
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();

    // Exact decimal satang match succeeds
    provider = slipOk(paidNow({ amount: 490.25 }));
    response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(200);
    expect(fulfillPromptPayIntent).toHaveBeenCalledTimes(1);
    provider.mockRestore();
  });

  it('answers an owner replay from completed local state without another provider call', async () => {
    vi.mocked(claimPromptPayIntent).mockResolvedValue({
      status: 'already_fulfilled',
      amount: 990,
      payment: { id: 'payment-1' },
    } as never);
    const provider = vi.spyOn(globalThis, 'fetch');

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(200);
    expect(provider).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it('releases a competing intent when the provider reference is already consumed', async () => {
    claimed('payment-2');
    vi.mocked(fulfillPromptPayIntent).mockRejectedValue(
      new Error('ER_DUP_ENTRY: provider reference already consumed'),
    );
    const provider = slipOk(paidNow());

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-2'));

    expect(response.status).toBe(400);
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-2');
    provider.mockRestore();
  });

  it('uses dot-notation action labels when logging verification failures', async () => {
    vi.mocked(claimPromptPayIntent).mockRejectedValue(new Error('unexpected db failure'));

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(500);
    expect(logError).toHaveBeenCalledWith(expect.any(Error), {
      action: 'commerce.promptpay.verify_failed',
    });
  });
});

describe('PromptPay slip receiver and transfer time', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(consumeAuthRateLimit).mockResolvedValue({ success: true, remaining: 9, resetTime: Date.now() + 60_000 });
    delete process.env.SLIPOK_EXPECTED_RECEIVER_DIGITS;
    delete process.env.SLIPOK_EXPECTED_RECEIVER_NAME;
    vi.mocked(auth).mockResolvedValue(session as never);
    vi.mocked(fulfillPromptPayIntent).mockResolvedValue({
      status: 'fulfilled',
      payment: { id: 'payment-1', amount: '990.00' },
      enrolledCount: 1,
      emailDetails: null,
    } as never);
  });

  afterEach(() => {
    restoreReceiverEnv();
  });

  const routes = [
    ['course', '@/app/api/slip/verify/route'],
    ['bundle', '@/app/api/bundles/slip/verify/route'],
  ] as const;

  it.each(routes)('%s: explains a slip that SlipOK says was not paid to the shop account', async (_target, path) => {
    claimed();
    const provider = slipOk({ success: false, code: 1014, message: 'บัญชีผู้รับไม่ตรงกับบัญชีหลักของร้าน' });

    const { POST } = await import(path);
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('สลิปนี้ไม่ได้โอนเข้าบัญชีของ MilerDev กรุณาตรวจสอบบัญชีปลายทาง');
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it('enforces local receiver digits check when SLIPOK_EXPECTED_RECEIVER_DIGITS is configured', async () => {
    process.env.SLIPOK_EXPECTED_RECEIVER_DIGITS = '1234, 5678';
    claimed();
    const { POST } = await import('@/app/api/slip/verify/route');

    // Missing receiver fails closed
    let provider = slipOk(paidNow());
    let response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('สลิปนี้ไม่ได้โอนเข้าบัญชีของ MilerDev กรุณาตรวจสอบบัญชีปลายทาง');
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();

    // Wrong digits fails closed
    provider = slipOk(paidNow({ receiver: { proxy: { value: 'xxx-xxx-9999' }, account: { value: 'xxx-x-x0000-x' } } }));
    response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(400);
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();

    // Matching proxy suffix succeeds
    provider = slipOk(paidNow({ receiver: { proxy: { value: 'xxx-xxx-1234' } } }));
    response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(200);
    expect(fulfillPromptPayIntent).toHaveBeenCalledTimes(1);
    provider.mockRestore();

    // Matching account suffix succeeds
    provider = slipOk(paidNow({ receiver: { account: { value: 'xxx-x-x5678-x' } } }));
    response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(200);
    expect(fulfillPromptPayIntent).toHaveBeenCalledTimes(2);
    provider.mockRestore();
  });

  it('enforces local receiver name check (case-insensitive substring) when SLIPOK_EXPECTED_RECEIVER_NAME is configured', async () => {
    process.env.SLIPOK_EXPECTED_RECEIVER_NAME = 'MilerDev';
    claimed();
    const { POST } = await import('@/app/api/slip/verify/route');

    let provider = slipOk(paidNow({ receiver: { displayName: 'นาย สมชาย', name: 'MR SOMCHAI' } }));
    let response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('สลิปนี้ไม่ได้โอนเข้าบัญชีของ MilerDev กรุณาตรวจสอบบัญชีปลายทาง');
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();

    provider = slipOk(paidNow({ receiver: { displayName: 'บริษัท ไมเลอร์', name: 'MR MILERDEV OFFICIAL' } }));
    response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(200);
    expect(fulfillPromptPayIntent).toHaveBeenCalledTimes(1);
    provider.mockRestore();
  });

  it('requires both receiver digits and name to match when both env vars are configured', async () => {
    process.env.SLIPOK_EXPECTED_RECEIVER_DIGITS = '1234';
    process.env.SLIPOK_EXPECTED_RECEIVER_NAME = 'MilerDev';
    claimed();
    const { POST } = await import('@/app/api/slip/verify/route');

    // Digits match, name does not -> rejected
    let provider = slipOk(paidNow({ receiver: { name: 'OTHER SHOP', proxy: { value: 'xxx-xxx-1234' } } }));
    let response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(400);
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();

    // Both match -> accepted
    provider = slipOk(paidNow({ receiver: { displayName: 'MilerDev Shop', account: { value: 'xxx-x-x1234-x' } } }));
    response = await POST(slipRequest('payment-1'));
    expect(response.status).toBe(200);
    expect(fulfillPromptPayIntent).toHaveBeenCalledTimes(1);
    provider.mockRestore();
  });

  it.each(routes)('%s: rejects a transfer made more than two hours before the payment attempt', async (_target, path) => {
    claimed('payment-1', minutesAgo(10));
    const provider = slipOk(paidNow({ transTimestamp: new Date(Date.now() - 3 * HOUR).toISOString() }));

    const { POST } = await import(path);
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('สลิปนี้โอนไว้นานก่อนสร้างรายการนี้ ระบบยืนยันเองไม่ได้ อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง');
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it('accepts a transfer made before a retried payment attempt, within two hours', async () => {
    // The buyer paid, let the first 30-minute attempt expire, and uploaded the slip to a new one.
    claimed('payment-1', minutesAgo(10));
    const provider = slipOk(paidNow({ transTimestamp: new Date(Date.now() - 1 * HOUR).toISOString() }));

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(200);
    expect(fulfillPromptPayIntent).toHaveBeenCalledWith(expect.objectContaining({ promptpayTransRef: 'ref-1' }));
    provider.mockRestore();
  });

  it('rejects a slip whose transfer time is in the future', async () => {
    claimed();
    const provider = slipOk(paidNow({ transTimestamp: new Date(Date.now() + HOUR).toISOString() }));

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(400);
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it('rejects a slip with no readable transfer time', async () => {
    claimed();
    const provider = slipOk({ success: true, data: { amount: 990, transRef: 'ref-1' } });

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(400);
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it('rejects oversized Content-Length with 413 before buffering multipart formData', async () => {
    const req = new Request('http://localhost/api/slip/verify', {
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=----boundary',
        'content-length': String(6 * 1024 * 1024 + 1),
      },
      body: '',
    });
    const formDataSpy = vi.spyOn(req, 'formData');

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(req);

    expect(response.status).toBe(413);
    expect(formDataSpy).not.toHaveBeenCalled();
    expect(claimPromptPayIntent).not.toHaveBeenCalled();
  });

  it('fails closed with 503 when durable rate limiting is unavailable', async () => {
    vi.mocked(consumeAuthRateLimit).mockRejectedValueOnce(new Error('db unavailable'));

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(503);
    expect(claimPromptPayIntent).not.toHaveBeenCalled();
  });

  it('enforces per-owner paymentId attempt cap before claiming or calling SlipOK without letting another member exhaust the bucket', async () => {
    vi.mocked(consumeAuthRateLimit).mockImplementation(async ({ namespace, identifier }) => (
      namespace === 'slip-verify-intent' && identifier === 'student-1:payment-1'
        ? { success: false, remaining: 0, resetTime: Date.now() + 60_000 }
        : { success: true, remaining: 9, resetTime: Date.now() + 60_000 }
    ));
    const provider = vi.spyOn(globalThis, 'fetch');

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(429);
    expect(claimPromptPayIntent).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();

    // Another member probing the same paymentId uses a distinct bucket and cannot consume student-1's quota.
    vi.mocked(consumeAuthRateLimit).mockClear();
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'student-2', name: 'Other', email: 'other@example.test' },
    } as never);
    vi.mocked(claimPromptPayIntent).mockRejectedValueOnce(new PromptPayIntentError('PAYMENT_OWNER_MISMATCH'));

    const foreignResponse = await POST(slipRequest('payment-1'));
    expect(foreignResponse.status).toBe(404);
    expect(consumeAuthRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      namespace: 'slip-verify-intent',
      identifier: 'student-2:payment-1',
    }));
    provider.mockRestore();
  });

  it.each([
    ['too_late', 6 * 60, 1],
    ['too_old', 5, 3 * 60],
  ] as const)('refuses a %s transfer and never tells the buyer to pay again', async (problem, attemptAge, transferAge) => {
    claimed('payment-1', minutesAgo(attemptAge));
    const provider = slipOk(paidNow({ transTimestamp: minutesAgo(transferAge).toISOString() }));

    const { POST } = await import('@/app/api/bundles/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/อย่าโอนซ้ำ.*ติดต่อ/);
    expect(fulfillPromptPayIntent).not.toHaveBeenCalled();
    expect(logEvent).toHaveBeenCalledWith(`commerce.promptpay.slip_refused.time_${problem}`, 'warn');
    provider.mockRestore();
  });

  it.each([
    [1002, 'error', /ไม่เกี่ยวกับสลิปของคุณ.*อย่าโอนซ้ำ.*ติดต่อ/],
    [1003, 'error', /ไม่เกี่ยวกับสลิปของคุณ.*อย่าโอนซ้ำ.*ติดต่อ/],
    [1004, 'error', /ไม่เกี่ยวกับสลิปของคุณ.*อย่าโอนซ้ำ.*ติดต่อ/],
    [1011, 'warn', /อย่าโอนซ้ำ.*ติดต่อ/],
    [1012, 'warn', /อย่าโอนซ้ำ.*ติดต่อ/],
  ] as const)('logs SlipOK refusal %s and never asks for another transfer', async (code, level, message) => {
    claimed();
    const provider = slipOk({ success: false, code, message: 'raw provider text' });

    const { POST } = await import('@/app/api/bundles/slip/verify/route');
    const { error } = await (await POST(slipRequest('payment-1'))).json();

    expect(error).toMatch(message);
    expect(error).not.toContain('การโอนเงินใหม่');
    expect(logEvent).toHaveBeenCalledTimes(1);
    expect(logEvent).toHaveBeenCalledWith(`commerce.promptpay.slip_refused.slipok_${code}`, level);
    provider.mockRestore();
  });

  it.each([
    [{ success: false, code: 812345678 }, 'slipok_unknown_code'],
    [{ success: false }, 'slipok_unknown_code'],
  ])('never copies an unexpected provider value into the log: %j', async (body, reason) => {
    claimed();
    const provider = slipOk(body);

    const { POST } = await import('@/app/api/bundles/slip/verify/route');
    await POST(slipRequest('payment-1'));

    expect(logEvent).toHaveBeenCalledWith(`commerce.promptpay.slip_refused.${reason}`, 'error');
    provider.mockRestore();
  });

  it.each([
    ['a timeout, which leaves the payment locked', () => Promise.reject(new DOMException('aborted', 'AbortError')), 'slipok_timeout', false],
    ['an answer that is not JSON', async () => new Response('<html>', { status: 502 }), 'slipok_unreachable', true],
  ] as const)('logs %s', async (_name, answer, reason, released) => {
    claimed();
    const provider = vi.spyOn(globalThis, 'fetch').mockImplementation(answer);

    const { POST } = await import('@/app/api/bundles/slip/verify/route');

    expect((await POST(slipRequest('payment-1'))).status).toBe(503);
    expect(logEvent).toHaveBeenCalledWith(`commerce.promptpay.slip_refused.${reason}`, 'error');
    expect(vi.mocked(releasePromptPayIntent).mock.calls.length > 0).toBe(released);
    provider.mockRestore();
  });

  it('logs a refused attempt and a used-up try limit', async () => {
    const { POST } = await import('@/app/api/bundles/slip/verify/route');

    vi.mocked(claimPromptPayIntent).mockRejectedValueOnce(new PromptPayIntentError('PAYMENT_INTENT_EXPIRED'));
    expect((await POST(slipRequest('payment-1'))).status).toBe(410);
    expect(logEvent).toHaveBeenLastCalledWith('commerce.promptpay.slip_refused.payment_intent_expired', 'warn');

    vi.mocked(consumeAuthRateLimit).mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60_000 });
    expect((await POST(slipRequest('payment-1'))).status).toBe(429);
    expect(logEvent).toHaveBeenLastCalledWith('commerce.promptpay.slip_refused.rate_limited', 'warn');
  });

  it('maps upstream SlipOK errors to fixed Thai messages without leaking provider operational messages', async () => {
    claimed();
    const provider = slipOk({
      success: false,
      code: 1001,
      message: 'Branch 12345 quota exhausted / invalid API key',
    });

    const { POST } = await import('@/app/api/slip/verify/route');
    const response = await POST(slipRequest('payment-1'));

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBe('ระบบตรวจสลิปขัดข้อง ไม่เกี่ยวกับสลิปของคุณ อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง');
    expect(body.error).not.toContain('quota');
    expect(body.error).not.toContain('API key');
    expect(releasePromptPayIntent).toHaveBeenCalledWith('payment-1');
    provider.mockRestore();
  });
});
