import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  logEvent: vi.fn(),
}));

vi.mock('@/lib/error-handler', () => ({
  logEvent: mocks.logEvent,
}));

import {
  assertProductionStartupEnv,
  shouldEnforceProductionEnv,
} from '@/lib/runtime/startup-env';

const VALID_PROD_ENV = {
  NODE_ENV: 'production',
  AUTH_SECRET: 'super-secret-value-never-to-be-printed',
  DATABASE_URL: 'mysql://user:pass@db.internal:3306/milerdev',
  NEXTAUTH_URL: 'https://milerdev.com',
  NEXT_PUBLIC_APP_URL: 'https://milerdev.com',
  STRIPE_SECRET_KEY: 'sk_live_secret_123',
  STRIPE_WEBHOOK_SECRET: 'whsec_secret_value_123',
  RESEND_API_KEY: 're_secret_123',
  SLIPOK_API_KEY: 'slipok_api_secret_123',
  SLIPOK_BRANCH_ID: 'branch_123',
  PROMPTPAY_ID: '0812345678',
  BUNNY_LIBRARY_ID: '12345',
  BUNNY_STREAM_TOKEN_KEY: 'bunny_token_secret_123',
  TURNSTILE_SECRET: 'turnstile_secret_123',
  TURNSTILE_HOSTNAMES: 'milerdev.com,www.milerdev.com',
} as const;

describe('production startup env validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes cleanly with zero warnings when all production environment variables are valid', () => {
    expect(shouldEnforceProductionEnv(VALID_PROD_ENV)).toBe(true);
    expect(() => assertProductionStartupEnv(VALID_PROD_ENV)).not.toThrow();
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it('accepts AUTH_URL as an alternative to NEXTAUTH_URL without warning', () => {
    const env = {
      ...VALID_PROD_ENV,
      NEXTAUTH_URL: undefined,
      AUTH_URL: 'https://milerdev.com',
    };
    expect(() => assertProductionStartupEnv(env)).not.toThrow();
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it('skips enforcement in development, test, Next.js build phase, and loopback E2E environments', () => {
    expect(shouldEnforceProductionEnv({ NODE_ENV: 'development' })).toBe(false);
    expect(shouldEnforceProductionEnv({ NODE_ENV: 'test' })).toBe(false);
    expect(
      shouldEnforceProductionEnv({
        NODE_ENV: 'production',
        NEXT_PHASE: 'phase-production-build',
      }),
    ).toBe(false);
    expect(
      shouldEnforceProductionEnv({
        NODE_ENV: 'production',
        NEXTAUTH_URL: 'http://127.0.0.1:3100',
        NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3100',
      }),
    ).toBe(false);
    expect(
      shouldEnforceProductionEnv({
        NODE_ENV: 'production',
        NEXTAUTH_URL: 'http://localhost:3000',
      }),
    ).toBe(false);

    expect(() =>
      assertProductionStartupEnv({
        NODE_ENV: 'production',
        NEXTAUTH_URL: 'http://127.0.0.1:3100',
      }),
    ).not.toThrow();
    expect(shouldEnforceProductionEnv({
      NODE_ENV: 'production',
      E2E_LOCAL_MODE: '1',
      AUTH_URL: 'https://milerdev.com',
    })).toBe(false);
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it('still enforces production checks when a stray loopback URL is mixed with a real production URL', () => {
    expect(shouldEnforceProductionEnv({
      NODE_ENV: 'production',
      AUTH_URL: 'https://milerdev.com',
      NEXTAUTH_URL: 'http://localhost:3000',
    })).toBe(true);

    expect(() =>
      assertProductionStartupEnv({
        NODE_ENV: 'production',
        AUTH_SECRET: 'valid-secret',
        DATABASE_URL: 'mysql://user:pass@db.internal:3306/milerdev',
        AUTH_URL: 'https://milerdev.com',
        NEXTAUTH_URL: 'http://localhost:3000',
      }),
    ).toThrow(/NEXTAUTH_URL \(must be a valid https:\/\/ URL\)/);
  });

  it('fails fast when AUTH_SECRET or DATABASE_URL is missing/invalid or explicitly configured URLs are not https:// without leaking values', () => {
    const secretMarker = 'LEAK_CHECK_SECRET_VALUE_98765';
    const invalidDbMarker = 'postgres://user:dbsecret@host/db';
    const invalidAuthUrlMarker = 'http://milerdev.com/secret-auth-marker';
    const invalidAppUrlMarker = 'not-a-url-marker';

    let caught: Error | null = null;
    try {
      assertProductionStartupEnv({
        NODE_ENV: 'production',
        AUTH_SECRET: '',
        DATABASE_URL: invalidDbMarker,
        AUTH_URL: invalidAuthUrlMarker,
        NEXTAUTH_URL: 'http://milerdev.com/nextauth-marker',
        NEXT_PUBLIC_APP_URL: invalidAppUrlMarker,
      });
    } catch (error) {
      caught = error as Error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught!.message).toContain('AUTH_SECRET (missing)');
    expect(caught!.message).toContain('DATABASE_URL (must be a valid mysql:// URL)');
    expect(caught!.message).toContain('AUTH_URL (must be a valid https:// URL)');
    expect(caught!.message).toContain('NEXTAUTH_URL (must be a valid https:// URL)');
    expect(caught!.message).toContain('NEXT_PUBLIC_APP_URL (must be a valid https:// URL)');
    expect(caught!.message).not.toContain(secretMarker);
    expect(caught!.message).not.toContain('dbsecret');
    expect(caught!.message).not.toContain(invalidAuthUrlMarker);
    expect(caught!.message).not.toContain('nextauth-marker');
    expect(caught!.message).not.toContain(invalidAppUrlMarker);
  });

  it('warns via structured logEvent instead of crashing boot when fallback-supported or provider vars are unset', () => {
    expect(() =>
      assertProductionStartupEnv({
        NODE_ENV: 'production',
        AUTH_SECRET: 'valid-production-secret',
        DATABASE_URL: 'mysql://user:pass@db.internal:3306/milerdev',
      }),
    ).not.toThrow();

    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.auth_url_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.next_public_app_url_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.stripe_secret_key_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.stripe_webhook_secret_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.resend_api_key_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.slipok_api_key_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.slipok_branch_id_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.promptpay_id_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.bunny_library_id_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.bunny_stream_token_key_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.turnstile_secret_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledWith('runtime.env.turnstile_hostnames_missing', 'warn');
    expect(mocks.logEvent).toHaveBeenCalledTimes(12);
  });
});
