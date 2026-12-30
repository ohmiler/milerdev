import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/auth/rate-limit', () => ({
  consumeAuthRateLimit: vi.fn(async () => ({ success: true, remaining: 9, resetTime: Date.now() + 60_000 })),
  authRateLimitUnavailableResponse: () => new Response(JSON.stringify({ error: 'Service temporarily unavailable.' }), { status: 503 }),
}));
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn() }));
vi.mock('@/lib/commerce/promptpay-presentation', () => ({
  loadPromptPayPresentation: vi.fn(),
}));
vi.mock('@/lib/security/rate-limit', () => ({
  checkRateLimit: vi.fn(() => ({ success: true, resetTime: Date.now() + 60_000 })),
  rateLimits: { sensitive: { maxRequests: 10, windowMs: 60_000 } },
  rateLimitResponse: vi.fn(() => new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 })),
}));

const selectQueue: unknown[][] = [];
const inserted: Record<string, unknown>[] = [];
const lockModes: string[] = [];

function queryChain(result: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const method of ['from', 'innerJoin', 'where', 'orderBy', 'groupBy']) {
    chain[method] = vi.fn(() => chain);
  }
  chain.limit = vi.fn(() => Promise.resolve(result));
  chain.for = vi.fn((mode: string) => {
    lockModes.push(mode);
    return Promise.resolve(result);
  });
  chain.then = (resolve: (value: unknown[]) => unknown) => Promise.resolve(resolve(result));
  return chain;
}

const tx = {
  select: vi.fn(() => queryChain(selectQueue.shift() ?? [])),
  insert: vi.fn(() => ({
    values: vi.fn((value: Record<string, unknown>) => {
      inserted.push(value);
      return Promise.resolve();
    }),
  })),
};

vi.mock('@/lib/db', () => ({
  db: {
    transaction: vi.fn((work: (transaction: typeof tx) => unknown) => work(tx)),
  },
}));

import { auth } from '@/lib/auth';
import { loadPromptPayPresentation } from '@/lib/commerce/promptpay-presentation';
import { buildPromptPayPayload } from '@/lib/commerce/promptpay-qr';
import { logError } from '@/lib/error-handler';
import { assertPromptPayIntentClaim, PROMPTPAY_INTENT_TTL_MS, type PromptPayIntentRecord } from '@/lib/commerce/promptpay-intent';

const studentSession = { user: { id: 'student-1' } };

function request(body: Record<string, unknown>) {
  return new Request('http://localhost/api/promptpay/intents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('PromptPay intent creation boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectQueue.length = 0;
    inserted.length = 0;
    lockModes.length = 0;
    vi.mocked(auth).mockResolvedValue(studentSession as never);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('creates an immutable owner-bound course attempt before transfer', async () => {
    selectQueue.push(
      [{
        id: 'course-1', title: 'Course', price: '990.00', promoPrice: null,
        promoStartsAt: null, promoEndsAt: null, status: 'published',
      }],
      [{ lessonCount: 1 }],
      [],
      [],
    );
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ courseId: 'course-1' }));

    expect(response.status).toBe(201);
    expect(inserted).toContainEqual(expect.objectContaining({
      userId: 'student-1',
      courseId: 'course-1',
      amount: '990.00',
      method: 'promptpay',
      status: 'pending',
    }));
    const body = await response.json();
    expect(body.paymentId).toBeTruthy();
    expect(body.expiresAt).toBeTruthy();
  });

  it('blocks creating a duplicate intent with 409 while a verifying payment exists for the same course', async () => {
    selectQueue.push(
      [{
        id: 'course-1', title: 'Course', price: '990.00', promoPrice: null,
        promoStartsAt: null, promoEndsAt: null, status: 'published',
      }],
      [{ lessonCount: 1 }],
      [],
      [{ id: 'pay-verifying-1' }],
    );
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ courseId: 'course-1' }));

    expect(response.status).toBe(409);
    expect(inserted).toHaveLength(0);
  });

  it.each([
    ['configured', '0812345678', true],
    ['not configured', '', false],
    ['misconfigured', '12345', false],
  ] as const)('returns a QR for the stored amount only when PromptPay is %s', async (_state, promptPayId, hasQr) => {
    vi.stubEnv('PROMPTPAY_ID', promptPayId);
    selectQueue.push(
      [{ id: 'course-1', title: 'Course', price: '990.00', promoPrice: null, status: 'published' }], [{ lessonCount: 1 }], [], [],
    );
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ courseId: 'course-1' }));

    expect(response.status).toBe(201);
    expect(inserted).toHaveLength(1);
    const body = await response.json();
    if (hasQr) {
      const QRCode = await import('qrcode');
      const payload = buildPromptPayPayload(promptPayId, 990);
      expect(payload).toContain('5406990.00');
      expect(body.promptpayQr).toBe(await QRCode.toDataURL(payload!, { errorCorrectionLevel: 'M', margin: 2, width: 480 }));
    } else {
      expect(body.promptpayQr).toBeNull();
    }
    expect(vi.mocked(logError)).toHaveBeenCalledTimes(promptPayId === '12345' ? 1 : 0);
  });

  it.each(['course', 'bundle'] as const)('keeps a new %s attempt claimable after MySQL DATETIME(0) storage rounding', async (type) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-05T12:00:00.750Z'));
    try {
      if (type === 'course') selectQueue.push(
        [{ id: 'course-1', title: 'Course', price: '990.00', promoPrice: null, status: 'published' }], [{ lessonCount: 1 }], [], [],
      );
      else selectQueue.push(
        [{ id: 'course-1', status: 'published' }, { id: 'course-2', status: 'published' }],
        [{ courseId: 'course-1', lessonCount: 1 }, { courseId: 'course-2', lessonCount: 1 }],
        [{ id: 'bundle-1', title: 'Bundle', price: '990.00', status: 'published' }], [], [],
      );
      const { POST } = await import('@/app/api/promptpay/intents/route');
      const response = await POST(request(type === 'course' ? { courseId: 'course-1' } : { bundleId: 'bundle-1' }));
      expect(response.status).toBe(201);
      expect(lockModes.every((mode) => mode === 'share')).toBe(true);
      const values = inserted[0];
      const storedTime = new Date(Math.round((values.createdAt as Date).getTime() / 1000) * 1000);
      const stored = { courseId: null, bundleId: null, ...values, createdAt: storedTime } as PromptPayIntentRecord;
      expect(assertPromptPayIntentClaim(stored, { userId: 'student-1', targetType: type }).status).toBe('claimable');
      expect((await response.json()).expiresAt).toBe(new Date(storedTime.getTime() + PROMPTPAY_INTENT_TTL_MS).toISOString());
    } finally { vi.useRealTimers(); }
  });

  describe('when the buyer already has an open attempt for the same product', () => {
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const openAttempt = (over: Record<string, unknown> = {}) => ({
      id: 'attempt-open', userId: 'student-1', courseId: 'course-1', bundleId: null, amount: '990.00', currency: 'THB',
      method: 'promptpay', status: 'pending', createdAt: minutesAgo(5), ...over,
    });
    const queueCourse = (latest: unknown[]) => selectQueue.push(
      [{ id: 'course-1', title: 'Course', price: '990.00', promoPrice: null, status: 'published' }], [{ lessonCount: 1 }], [], [], latest,
    );

    it('returns that attempt, its deadline and its QR instead of a second one', async () => {
      vi.stubEnv('PROMPTPAY_ID', '0812345678');
      const open = openAttempt();
      queueCourse([open]);
      const { POST } = await import('@/app/api/promptpay/intents/route');
      const response = await POST(request({ courseId: 'course-1', expectedAmount: '990.00' }));

      expect(response.status).toBe(200);
      expect(inserted).toHaveLength(0);
      const body = await response.json();
      expect(body).toMatchObject({
        paymentId: 'attempt-open', amount: 990, itemTitle: 'Course', resumed: true,
        expiresAt: new Date(open.createdAt.getTime() + PROMPTPAY_INTENT_TTL_MS).toISOString(),
      });
      expect(body.promptpayQr).toMatch(/^data:image\/png;base64,/);
    });

    it('returns an open bundle attempt as well', async () => {
      selectQueue.push(
        [{ id: 'course-1', status: 'published' }],
        [{ courseId: 'course-1', lessonCount: 1 }],
        [{ id: 'bundle-1', title: 'Bundle', price: '990.00', status: 'published' }], [], [],
        [openAttempt({ courseId: null, bundleId: 'bundle-1' })],
      );
      const { POST } = await import('@/app/api/promptpay/intents/route');
      const response = await POST(request({ bundleId: 'bundle-1' }));

      expect(response.status).toBe(200);
      expect(inserted).toHaveLength(0);
      expect(await response.json()).toMatchObject({ paymentId: 'attempt-open', itemTitle: 'Bundle', resumed: true });
    });

    it.each([
      ['its price is no longer the price', { amount: '490.00' }],
      ['it has too little time left for a transfer and a slip', { createdAt: minutesAgo(21) }],
      ['it has expired', { createdAt: minutesAgo(31) }],
      ['the latest attempt is a card payment', { method: 'stripe' }],
      ['it has no creation time', { createdAt: null }],
    ])('creates a new attempt when %s', async (_reason, over) => {
      queueCourse([openAttempt(over)]);
      const { POST } = await import('@/app/api/promptpay/intents/route');
      const response = await POST(request({ courseId: 'course-1' }));

      expect(response.status).toBe(201);
      expect(inserted).toHaveLength(1);
      const body = await response.json();
      expect(body.paymentId).toBe(inserted[0].id);
      expect(body.paymentId).not.toBe('attempt-open');
      expect(body.resumed).toBe(false);
    });
  });

  it('rejects a stale reviewed amount without inserting an attempt', async () => {
    selectQueue.push(
      [{ id: 'course-1', title: 'Course', price: '990.00', promoPrice: null, promoStartsAt: null, promoEndsAt: null, status: 'published' }],
      [{ lessonCount: 1 }], [], [],
    );
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ courseId: 'course-1', expectedAmount: '490.00' }));
    expect(response.status).toBe(409);
    expect(inserted).toHaveLength(0);
  });

  it('does not create an intent for an archived course', async () => {
    selectQueue.push([{
      id: 'course-1', title: 'Course', price: '990.00', promoPrice: null,
      promoStartsAt: null, promoEndsAt: null, status: 'archived',
    }]);
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ courseId: 'course-1' }));

    expect(response.status).toBe(404);
    expect(inserted).toHaveLength(0);
  });

  it('does not create an intent for a course with no lessons', async () => {
    selectQueue.push(
      [{
        id: 'course-1', title: 'Course', price: '990.00', promoPrice: null,
        promoStartsAt: null, promoEndsAt: null, status: 'published',
      }],
      [{ lessonCount: 0 }],
    );
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ courseId: 'course-1' }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: 'COURSE_NOT_READY' });
    expect(inserted).toHaveLength(0);
  });

  it('rejects a bundle before payment creation when any locked child is not published', async () => {
    selectQueue.push([
      { id: 'course-1', status: 'published' },
      { id: 'course-2', status: 'archived' },
    ]);
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ bundleId: 'bundle-1' }));

    expect(response.status).toBe(409);
    expect(inserted).toHaveLength(0);
  });

  it('rejects a bundle when any published child has no lessons', async () => {
    selectQueue.push(
      [
        { id: 'course-1', status: 'published' },
        { id: 'course-2', status: 'published' },
      ],
      [{ courseId: 'course-1', lessonCount: 2 }],
    );
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ bundleId: 'bundle-1' }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: 'BUNDLE_NOT_READY' });
    expect(inserted).toHaveLength(0);
  });

  it('rejects ambiguous targets', async () => {
    const { POST } = await import('@/app/api/promptpay/intents/route');
    const response = await POST(request({ courseId: 'course-1', bundleId: 'bundle-1' }));

    expect(response.status).toBe(400);
    expect(inserted).toHaveLength(0);
  });

  it('does not hand out the QR again once the time to pay is over, even while the slip is still taken', async () => {
    vi.stubEnv('PROMPTPAY_ID', '0812345678');
    const quote = { amountDue: '990.00', amountFormatted: '฿990.00', currency: 'THB' };
    const attemptIn = (state: string, msLeft: number) => ({
      canSubmitSlip: true,
      presentation: { quote, payment: { state }, attempt: { expiresAt: new Date(Date.now() + msLeft).toISOString() } },
    }) as never;
    vi.mocked(loadPromptPayPresentation)
      .mockResolvedValueOnce(attemptIn('pending', 60_000))
      .mockResolvedValueOnce(attemptIn('pending', -60_000))
      // The slip already passed: the buyer sends it again to get access, and must not transfer again.
      .mockResolvedValueOnce(attemptIn('verifying', 60_000));

    const { GET } = await import('@/app/api/promptpay/intents/route');
    const read = async () => (await GET(new Request('http://localhost/api/promptpay/intents?paymentId=pay-1'))).json();

    await expect(read()).resolves.toMatchObject({ canSubmitSlip: true, promptpayQr: expect.stringMatching(/^data:image/) });
    await expect(read()).resolves.toMatchObject({ canSubmitSlip: true, promptpayQr: null });
    await expect(read()).resolves.toMatchObject({ canSubmitSlip: true, promptpayQr: null });
  });

  it('includes deterministic promptpayQr on GET only when the attempt can still submit a slip', async () => {
    vi.stubEnv('PROMPTPAY_ID', '0812345678');
    vi.mocked(loadPromptPayPresentation)
      .mockResolvedValueOnce({
        canSubmitSlip: true,
        presentation: {
          payment: { state: 'pending' },
          quote: { amountDue: '990.00', amountFormatted: '฿990.00', currency: 'THB' },
          attempt: { expiresAt: new Date(Date.now() + 60_000).toISOString() },
        },
      } as never)
      .mockResolvedValueOnce({
        canSubmitSlip: false,
        presentation: {
          payment: { state: 'pending' },
          quote: { amountDue: '990.00', amountFormatted: '฿990.00', currency: 'THB' },
          attempt: { expiresAt: new Date(Date.now() + 60_000).toISOString() },
        },
      } as never);

    const { GET } = await import('@/app/api/promptpay/intents/route');
    const claimableResponse = await GET(new Request('http://localhost/api/promptpay/intents?paymentId=pay-1'));
    expect(claimableResponse.status).toBe(200);
    const claimableBody = await claimableResponse.json();
    expect(claimableBody.promptpayQr).toMatch(/^data:image\/png;base64,/);

    const lockedResponse = await GET(new Request('http://localhost/api/promptpay/intents?paymentId=pay-1'));
    expect(lockedResponse.status).toBe(200);
    const lockedBody = await lockedResponse.json();
    expect(lockedBody.promptpayQr).toBeNull();
  });
});
