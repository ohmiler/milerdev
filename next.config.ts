import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  cacheMaxMemorySize: 0,
  turbopack: {
    root: process.cwd(),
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
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '**.b-cdn.net',
      },
      {
        protocol: 'https',
        hostname: '**.bunny.net',
      },
      {
        protocol: 'https',
        hostname: '**.slipok.com',
      },
    ],
  },
};

export default nextConfig;
