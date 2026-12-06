import type { NextConfig } from "next";

function resolveBunnyCdnHostname(rawUrl = process.env.BUNNY_CDN_URL): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return '**.b-cdn.net';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && parsed.hostname) {
      return parsed.hostname.toLowerCase();
    }
  } catch {
    // Fall back to wildcard Bunny pull-zone domain when env is unset or invalid.
  }

  return '**.b-cdn.net';
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: ['127.0.0.1'],
  cacheMaxMemorySize: 0,
  turbopack: {
    root: process.cwd(),
  },
  // Universal fallback security headers for routes that bypass src/proxy.ts (e.g. static assets, image optimizer).
  async headers() {
    const isProduction = process.env.NODE_ENV === 'production';
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ...(isProduction
        ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' }]
        : []),
    ];

    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
  // Retired public sections send old links and bookmarks to their active replacements.
  async redirects() {
    return [
      { source: '/blog', destination: '/', permanent: true },
      { source: '/blog/:path*', destination: '/', permanent: true },
      // The handbook was removed (ADR 0019); old chapter links and bookmarks land on the home page.
      { source: '/handbook', destination: '/', permanent: true },
      { source: '/handbook/:path*', destination: '/', permanent: true },
      // The /stack showcase page was retired in the Lean System Refactor; send old links to /about.
      { source: '/stack', destination: '/about', permanent: true },
      { source: '/stack/:path*', destination: '/about', permanent: true },
    ];
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    maximumRedirects: 0,
    maximumResponseBody: 10 * 1024 * 1024,
    maximumDiskCacheSize: 256 * 1024 * 1024,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: resolveBunnyCdnHostname(),
      },
    ],
  },
};

export default nextConfig;
