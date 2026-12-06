import { describe, expect, it } from 'vitest';

import {
  assertProductionStartupEnv,
  shouldEnforceProductionEnv,
} from '@/lib/runtime/startup-env';

const VALID_PROD_ENV = {
  NODE_ENV: 'production',
  AUTH_SECRET: 'super-secret-value-never-to-be-printed',
  NEXTAUTH_URL: 'https://milerdev.com',
  NEXT_PUBLIC_APP_URL: 'https://milerdev.com',
  STRIPE_WEBHOOK_SECRET: 'whsec_secret_value_123',
  SLIPOK_API_KEY: 'slipok_api_secret_123',
  SLIPOK_BRANCH_ID: 'branch_123',
  BUNNY_STREAM_TOKEN_KEY: 'bunny_token_secret_123',
} as const;

describe('production startup env validation', () => {
  it('passes when all required production environment variables are valid', () => {
    expect(shouldEnforceProductionEnv(VALID_PROD_ENV)).toBe(true);
    expect(() => assertProductionStartupEnv(VALID_PROD_ENV)).not.toThrow();
  });

  it('accepts AUTH_URL as an alternative to NEXTAUTH_URL', () => {
    const env = {
      ...VALID_PROD_ENV,
      NEXTAUTH_URL: undefined,
      AUTH_URL: 'https://milerdev.com',
    };
    expect(() => assertProductionStartupEnv(env)).not.toThrow();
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
  });

  it('fails fast on missing or non-HTTPS production env vars without leaking any env values', () => {
    const secretMarker = 'LEAK_CHECK_SECRET_VALUE_98765';
    const invalidUrlMarker = 'http://milerdev.com/secret-path-marker';
    const brokenEnv = {
      NODE_ENV: 'production',
      AUTH_SECRET: secretMarker,
      NEXTAUTH_URL: invalidUrlMarker,
      NEXT_PUBLIC_APP_URL: 'not-a-url-marker',
      STRIPE_WEBHOOK_SECRET: '',
      SLIPOK_API_KEY: '   ',
      SLIPOK_BRANCH_ID: undefined,
      BUNNY_STREAM_TOKEN_KEY: undefined,
    };

    let caught: Error | null = null;
    try {
      assertProductionStartupEnv(brokenEnv);
    } catch (error) {
      caught = error as Error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught!.message).toContain('NEXTAUTH_URL');
    expect(caught!.message).toContain('NEXT_PUBLIC_APP_URL');
    expect(caught!.message).toContain('STRIPE_WEBHOOK_SECRET');
    expect(caught!.message).toContain('SLIPOK_API_KEY');
    expect(caught!.message).toContain('SLIPOK_BRANCH_ID');
    expect(caught!.message).toContain('BUNNY_STREAM_TOKEN_KEY');
    expect(caught!.message).not.toContain(secretMarker);
    expect(caught!.message).not.toContain(invalidUrlMarker);
    expect(caught!.message).not.toContain('not-a-url-marker');
  });

  it('fails fast when AUTH_SECRET is missing in non-loopback production', () => {
    const env = { ...VALID_PROD_ENV, AUTH_SECRET: '' };
    expect(() => assertProductionStartupEnv(env)).toThrow('AUTH_SECRET (missing)');
  });
});
