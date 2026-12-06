import { describe, expect, it } from 'vitest';
import type { ErrorEvent } from '@sentry/nextjs';
import {
  isServerSentryEnabled,
  parseSentryDsnOrigin,
  redactSensitiveString,
  SENTRY_SAFE_DATA_COLLECTION,
  scrubSentryEvent,
} from '@/lib/observability/sentry-scrub';

describe('Sentry PII scrubbing and DSN parsing', () => {
  it('disables automatic PII/body/cookie/query/db/locals collection in Sentry v11 dataCollection', () => {
    expect(SENTRY_SAFE_DATA_COLLECTION).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { allow: ['x-request-id', 'content-type', 'accept'] },
        response: false,
      },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    });
  });
  it('parses only valid https:// DSN origins for CSP connect-src', () => {
    expect(parseSentryDsnOrigin(undefined)).toBeNull();
    expect(parseSentryDsnOrigin('')).toBeNull();
    expect(parseSentryDsnOrigin('http://public@ingest.sentry.io/1')).toBeNull();
    expect(parseSentryDsnOrigin('not-a-url')).toBeNull();
    expect(parseSentryDsnOrigin('https://abc123@o123456.ingest.us.sentry.io/7890')).toBe(
      'https://o123456.ingest.us.sentry.io',
    );
  });

  it('enables server Sentry only when SENTRY_DSN is non-empty', () => {
    expect(isServerSentryEnabled({})).toBe(false);
    expect(isServerSentryEnabled({ SENTRY_DSN: '   ' })).toBe(false);
    expect(isServerSentryEnabled({ SENTRY_DSN: 'https://abc@o1.ingest.sentry.io/1' })).toBe(true);
  });

  it('strips cookies, sensitive headers, request body, user PII, and secrets from Sentry events', () => {
    const token64 = 'a'.repeat(64);
    const event = {
      message: `Failed for alice@example.com with Bearer secret-token-value and ${token64}`,
      user: {
        id: 'user-opaque-1',
        email: 'alice@example.com',
        username: 'alice',
        ip_address: '203.0.113.10',
      },
      request: {
        url: 'https://milerdev.com/verify-email?token=supersecret&email=alice@example.com',
        query_string: 'token=supersecret',
        cookies: { 'authjs.session-token': 'jwt-cookie' },
        data: { password: 'MyPassword123!', slip: 'base64-slip-data' },
        headers: {
          cookie: 'authjs.session-token=secret',
          authorization: 'Bearer topsecret',
          'x-authorization': 'slipok-secret',
          'x-forwarded-for': '203.0.113.10',
          'x-real-ip': '203.0.113.10',
          'stripe-signature': 't=123,v1=sig',
          'x-request-id': 'req-12345678',
        },
      },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'mysql://root:dbpass@db.internal:3306/milerdev sk_live_1234567890abcdef',
          },
        ],
      },
      breadcrumbs: [
        {
          message: 'Contacting alice@example.com',
          data: {
            email: 'alice@example.com',
            authorization: 'Bearer hidden',
            safeKey: 'ok',
          },
        },
      ],
      extra: {
        passwordHash: 'argon2-hash',
        nested: { slipImage: 'binary', detail: 'contact bob@example.com' },
      },
    } as unknown as ErrorEvent;

    const scrubbed = scrubSentryEvent(event);
    const serialized = JSON.stringify(scrubbed);

    expect(scrubbed.user).toEqual({ id: 'user-opaque-1' });
    expect(scrubbed.request?.cookies).toBeUndefined();
    expect(scrubbed.request?.data).toBeUndefined();
    expect(scrubbed.request?.url).toBe('https://milerdev.com/verify-email');
    expect(scrubbed.request?.query_string).toBe('[REDACTED]');
    expect(scrubbed.request?.headers).toEqual({ 'x-request-id': 'req-12345678' });

    expect(serialized).not.toContain('alice@example.com');
    expect(serialized).not.toContain('bob@example.com');
    expect(serialized).not.toContain('dbpass');
    expect(serialized).not.toContain('sk_live_1234567890abcdef');
    expect(serialized).not.toContain('secret-token-value');
    expect(serialized).not.toContain('topsecret');
    expect(serialized).not.toContain('slipok-secret');
    expect(serialized).not.toContain('203.0.113.10');
    expect(serialized).not.toContain('MyPassword123!');
    expect(serialized).not.toContain('base64-slip-data');
    expect(serialized).not.toContain(token64);
    expect(scrubbed.extra).toEqual({
      passwordHash: '[REDACTED]',
      nested: { slipImage: '[REDACTED]', detail: 'contact [REDACTED_EMAIL]' },
    });
  });

  it('redacts JWTs cleanly', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature_part_123';
    expect(redactSensitiveString(`token=${jwt}`)).toBe('token=[REDACTED_JWT]');
  });
});
