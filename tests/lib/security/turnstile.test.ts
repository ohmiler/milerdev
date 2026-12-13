import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  logError: vi.fn(),
}));

vi.mock('@/lib/error-handler', () => ({
  logError: mocks.logError,
}));

import {
  DEFAULT_TURNSTILE_SITE_KEY,
  getPublicTurnstileSiteKey,
  isTurnstileEnabled,
  verifyTurnstileToken,
} from '@/lib/security/turnstile';

describe('Cloudflare Turnstile server-side verification', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv('TURNSTILE_SECRET', '');
    vi.stubEnv('TURNSTILE_HOSTNAMES', '');
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
  });

  it('skips verification and hides sitekey when TURNSTILE_SECRET is not configured outside production', async () => {
    expect(isTurnstileEnabled()).toBe(false);
    expect(getPublicTurnstileSiteKey()).toBeNull();

    const result = await verifyTurnstileToken({
      token: undefined,
      expectedAction: 'register',
      clientIp: '203.0.113.10',
    });
    expect(result).toEqual({ ok: true, skipped: true });
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it('fails closed and logs an error when TURNSTILE_SECRET is missing in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://milerdev.com');

    const result = await verifyTurnstileToken({
      token: 'any-token',
      expectedAction: 'register',
      clientIp: '203.0.113.10',
    });

    expect(result).toEqual({ ok: false, reason: 'missing_secret' });
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'security.turnstile.secret_missing' },
    );
  });

  it('still skips missing TURNSTILE_SECRET in local E2E and loopback production builds', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://milerdev.com');
    vi.stubEnv('E2E_LOCAL_MODE', '1');

    expect(
      await verifyTurnstileToken({ token: undefined, expectedAction: 'contact' }),
    ).toEqual({ ok: true, skipped: true });

    vi.stubEnv('E2E_LOCAL_MODE', '');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://127.0.0.1:3100');

    expect(
      await verifyTurnstileToken({ token: undefined, expectedAction: 'forgot-password' }),
    ).toEqual({ ok: true, skipped: true });
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it('returns the configured or default public sitekey when TURNSTILE_SECRET is set', () => {
    vi.stubEnv('TURNSTILE_SECRET', 'test-turnstile-secret');
    expect(isTurnstileEnabled()).toBe(true);
    expect(getPublicTurnstileSiteKey()).toBe(DEFAULT_TURNSTILE_SITE_KEY);

    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '0x4AAAAAACustomKey');
    expect(getPublicTurnstileSiteKey()).toBe('0x4AAAAAACustomKey');
  });

  it('fails closed when TURNSTILE_HOSTNAMES is missing or token is invalid', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'test-turnstile-secret');

    const noHostnames = await verifyTurnstileToken({
      token: 'valid-token',
      expectedAction: 'register',
    });
    expect(noHostnames).toEqual({ ok: false, reason: 'missing_allowed_hostnames' });

    vi.stubEnv('TURNSTILE_HOSTNAMES', 'milerdev.com,www.milerdev.com');

    expect(
      await verifyTurnstileToken({ token: '', expectedAction: 'register' }),
    ).toEqual({ ok: false, reason: 'invalid_token_format' });

    expect(
      await verifyTurnstileToken({ token: 'x'.repeat(2049), expectedAction: 'register' }),
    ).toEqual({ ok: false, reason: 'invalid_token_format' });
  });

  it('accepts a valid siteverify response matching action and allowed hostname', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'test-turnstile-secret');
    vi.stubEnv('TURNSTILE_HOSTNAMES', 'milerdev.com, www.milerdev.com');

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          action: 'contact',
          hostname: 'milerdev.com',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await verifyTurnstileToken({
      token: 'fresh-token-123',
      expectedAction: 'contact',
      clientIp: '203.0.113.42',
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(init.method).toBe('POST');
    const body = init.body as URLSearchParams;
    expect(body.get('secret')).toBe('test-turnstile-secret');
    expect(body.get('response')).toBe('fresh-token-123');
    expect(body.get('remoteip')).toBe('203.0.113.42');
  });

  it('rejects mismatched action, unapproved hostname, failed success, or upstream errors', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'test-turnstile-secret');
    vi.stubEnv('TURNSTILE_HOSTNAMES', 'milerdev.com,www.milerdev.com');

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, action: 'login', hostname: 'milerdev.com' }), { status: 200 }),
    ) as typeof fetch;
    expect(
      await verifyTurnstileToken({ token: 'tok', expectedAction: 'register' }),
    ).toEqual({ ok: false, reason: 'verification_rejected' });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, action: 'register', hostname: 'localhost' }), { status: 200 }),
    ) as typeof fetch;
    expect(
      await verifyTurnstileToken({ token: 'tok', expectedAction: 'register' }),
    ).toEqual({ ok: false, reason: 'verification_rejected' });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: false, 'error-codes': ['timeout-or-duplicate'] }), { status: 200 }),
    ) as typeof fetch;
    expect(
      await verifyTurnstileToken({ token: 'replayed-tok', expectedAction: 'register' }),
    ).toEqual({ ok: false, reason: 'verification_rejected' });

    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network timeout')) as typeof fetch;
    expect(
      await verifyTurnstileToken({ token: 'tok', expectedAction: 'forgot-password' }),
    ).toEqual({ ok: false, reason: 'siteverify_error' });
    expect(mocks.logError).toHaveBeenCalledTimes(1);
  });
});
