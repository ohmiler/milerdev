import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  BUNNY_CDN_URL: process.env.BUNNY_CDN_URL,
};

function restoreEnv() {
  if (originalEnv.NODE_ENV === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
  else (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv.NODE_ENV;

  if (originalEnv.BUNNY_CDN_URL === undefined) delete process.env.BUNNY_CDN_URL;
  else process.env.BUNNY_CDN_URL = originalEnv.BUNNY_CDN_URL;
}

describe('next.config.ts security hardening', () => {
  beforeEach(() => {
    vi.resetModules();
    restoreEnv();
  });

  afterEach(() => {
    restoreEnv();
  });

  it('disables X-Powered-By and sets bounded image optimizer limits', async () => {
    delete process.env.BUNNY_CDN_URL;
    const { default: nextConfig } = await import('../../next.config');

    expect(nextConfig.poweredByHeader).toBe(false);
    expect(nextConfig.images?.maximumRedirects).toBe(0);
    expect(nextConfig.images?.maximumResponseBody).toBe(10 * 1024 * 1024);
    expect(nextConfig.images?.maximumDiskCacheSize).toBe(256 * 1024 * 1024);
    expect(nextConfig.images?.remotePatterns).toEqual([
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: '**.b-cdn.net' },
    ]);
  });

  it('pins Bunny CDN remotePattern to exact BUNNY_CDN_URL hostname when configured', async () => {
    process.env.BUNNY_CDN_URL = 'https://cdn-milerdev.b-cdn.net/assets';
    const { default: nextConfig } = await import('../../next.config');

    expect(nextConfig.images?.remotePatterns).toEqual([
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'cdn-milerdev.b-cdn.net' },
    ]);
  });

  it('falls back to **.b-cdn.net when BUNNY_CDN_URL is invalid or non-HTTPS', async () => {
    process.env.BUNNY_CDN_URL = 'http://insecure.b-cdn.net';
    let mod = await import('../../next.config');
    expect(mod.default.images?.remotePatterns).toContainEqual({
      protocol: 'https',
      hostname: '**.b-cdn.net',
    });

    vi.resetModules();
    process.env.BUNNY_CDN_URL = 'not-a-valid-url';
    mod = await import('../../next.config');
    expect(mod.default.images?.remotePatterns).toContainEqual({
      protocol: 'https',
      hostname: '**.b-cdn.net',
    });
  });

  it('returns fallback security headers for /(.*) and adds HSTS only in production', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
    const { default: nextConfig } = await import('../../next.config');

    const devRules = await nextConfig.headers!();
    expect(devRules).toHaveLength(1);
    expect(devRules[0].source).toBe('/(.*)');
    expect(devRules[0].headers).toEqual([
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ]);

    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    const prodRules = await nextConfig.headers!();
    expect(prodRules[0].headers).toContainEqual({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains; preload',
    });
  });
});
