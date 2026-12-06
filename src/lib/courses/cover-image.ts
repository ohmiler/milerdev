import { normalizeImageUrl } from '@/lib/url';

// Hosts whose covers the image optimizer may fetch and resize. Each must also be allowed by
// images.remotePatterns in next.config.ts, or the optimizer refuses the request.
export const OPTIMIZED_COVER_HOSTS = ['b-cdn.net', 'lh3.googleusercontent.com'] as const;

export function isOptimizedCoverHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === 'lh3.googleusercontent.com' || normalized.endsWith('.b-cdn.net');
}

export interface CoverImage {
  src: string;
  // False when the cover is served as uploaded: a host the optimizer may not fetch, or a local
  // path with a query string, which next/image refuses without images.localPatterns.
  optimized: boolean;
}

/** Where to load a course or bundle cover from, and whether it can be resized for the screen. */
export function resolveCoverImage(value: string | null | undefined): CoverImage | null {
  const src = normalizeImageUrl(value);
  if (!src) return null;
  if (src.startsWith('/')) return { src, optimized: !src.includes('?') };

  const { protocol, hostname } = new URL(src);
  const optimized = protocol === 'https:' && isOptimizedCoverHost(hostname);
  return { src, optimized };
}
