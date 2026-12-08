import 'server-only';

import { SITE_URL } from '@/lib/content/seo';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { isAllowedBunnyHost, type BunnyHostEnv } from '@/lib/media/bunny-hosts';

const FETCH_TIMEOUT_MS = 5_000;
const FONT_CACHE_TTL_MS = 10 * 60 * 1000;
const FONT_CACHE_MAX_ENTRIES = 32;
const OG_IMAGE_CACHE_TTL_MS = 5 * 60 * 1000;
const OG_IMAGE_CACHE_MAX_ENTRIES = 16;
const MAX_FONT_CSS_BYTES = 64 * 1024;
const MAX_FONT_FILE_BYTES = 2 * 1024 * 1024;

// Uploaded covers can be several megabytes. The renderer embeds images in an SVG that libvips refuses past
// about 10 MB ("Buffer size limit exceeded"), so each cover goes through the site's image optimizer first.
const COVER_WIDTH = 384;
export const MAX_COVER_BYTES = 1_500_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class BoundedTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(private readonly maxEntries: number) {}

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number, now = Date.now()): void {
    this.store.delete(key);
    if (this.store.size >= this.maxEntries) {
      for (const [entryKey, entry] of this.store) {
        if (entry.expiresAt <= now) this.store.delete(entryKey);
      }
    }
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
    this.store.set(key, { value, expiresAt: now + ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}

const fontCache = new BoundedTtlCache<ArrayBuffer>(FONT_CACHE_MAX_ENTRIES);
const inFlightFonts = new Map<string, Promise<ArrayBuffer>>();
const ogImageCache = new BoundedTtlCache<Uint8Array>(OG_IMAGE_CACHE_MAX_ENTRIES);
const inFlightOgImages = new Map<string, Promise<Uint8Array>>();

/** Clears in-memory share-image caches (intended for tests). */
export function clearShareImageCaches(): void {
  fontCache.clear();
  inFlightFonts.clear();
  ogImageCache.clear();
  inFlightOgImages.clear();
}

async function readResponseBytesWithLimit(
  response: Response,
  maxBytes: number,
  label: string,
): Promise<Buffer> {
  const rawContentLength = response.headers.get('content-length');
  if (rawContentLength !== null) {
    const parsedLength = Number(rawContentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`${label} too large: ${parsedLength} bytes`);
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`${label} too large: exceeded ${maxBytes} bytes`);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    return Buffer.concat(chunks, totalBytes);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > maxBytes) {
    throw new Error(`${label} too large: ${bytes.byteLength} bytes`);
  }
  return bytes;
}

/**
 * A Google Fonts stylesheet for only these characters, which answers with a TrueType file the share image
 * renderer can read (it cannot read the site's woff2 files).
 */
export function googleFontCssUrl(family: string, weight: number, text: string): string {
  const characters = [...new Set(text)].join('');
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&text=${encodeURIComponent(characters)}`;
}

/** The font file a Google Fonts stylesheet points at, or null when it names none. */
export function readFontFileUrl(css: string): string | null {
  const raw = css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:opentype|truetype)'\)/)?.[1]?.trim();
  if (!raw) return null;
  return raw.replace(/^['"]|['"]$/g, '');
}

/** Validates that a font URL points strictly to HTTPS fonts.gstatic.com with no credentials or custom port. */
export function isTrustedGoogleFontUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'fonts.gstatic.com' &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port
    );
  } catch {
    return false;
  }
}

export async function loadGoogleFont(family: string, weight: number, text: string): Promise<ArrayBuffer> {
  const canonicalChars = [...new Set(text)].sort().join('');
  const cacheKey = `${family}:${weight}:${canonicalChars}`;

  const cached = fontCache.get(cacheKey);
  if (cached) return cached;

  const existingPromise = inFlightFonts.get(cacheKey);
  if (existingPromise) return existingPromise;

  const fetchPromise = (async () => {
    const cssResponse = await fetch(googleFontCssUrl(family, weight, text), {
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!cssResponse.ok) throw new Error(`Font stylesheet failed: ${cssResponse.status}`);

    const cssBytes = await readResponseBytesWithLimit(cssResponse, MAX_FONT_CSS_BYTES, 'Font stylesheet');
    const fontUrl = readFontFileUrl(cssBytes.toString('utf8'));
    if (!fontUrl) throw new Error('Font stylesheet named no TrueType file');
    if (!isTrustedGoogleFontUrl(fontUrl)) {
      throw new Error('Font file URL is not on trusted host fonts.gstatic.com');
    }

    const fontResponse = await fetch(fontUrl, {
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!fontResponse.ok) throw new Error(`Font file failed: ${fontResponse.status}`);

    const fontBytes = await readResponseBytesWithLimit(fontResponse, MAX_FONT_FILE_BYTES, 'Font file');
    const arrayBuffer = new ArrayBuffer(fontBytes.byteLength);
    new Uint8Array(arrayBuffer).set(fontBytes);
    fontCache.set(cacheKey, arrayBuffer, FONT_CACHE_TTL_MS);
    return arrayBuffer;
  })();

  inFlightFonts.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    inFlightFonts.delete(cacheKey);
  }
}

function parseTrustedOrigin(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Where to fetch a cover for the share image: strictly limited to local `/` paths and trusted
 * Bunny CDN (`BUNNY_CDN_URL` / `BUNNY_CDN_HOSTNAME`) or `lh3.googleusercontent.com` hosts via the
 * site's image optimizer so server-side fetch never hits arbitrary or internal hosts.
 */
export function shareImageCoverUrl(
  value: string,
  origin: string = SITE_URL,
  bunnyEnv: string | BunnyHostEnv | undefined = {
    BUNNY_CDN_URL: process.env.BUNNY_CDN_URL,
    BUNNY_CDN_HOSTNAME: process.env.BUNNY_CDN_HOSTNAME,
  },
): string | null {
  const safeOrigin = parseTrustedOrigin(origin);
  if (!safeOrigin) return null;

  const cover = resolveCoverImage(value);
  if (!cover) return null;

  if (cover.src.startsWith('/')) {
    return cover.optimized
      ? `${safeOrigin}/_next/image?url=${encodeURIComponent(cover.src)}&w=${COVER_WIDTH}&q=75`
      : `${safeOrigin}${cover.src}`;
  }

  let parsedCover: URL;
  try {
    parsedCover = new URL(cover.src);
  } catch {
    return null;
  }

  if (
    parsedCover.protocol !== 'https:' ||
    parsedCover.username ||
    parsedCover.password ||
    parsedCover.port
  ) {
    return null;
  }

  const host = parsedCover.hostname.toLowerCase();
  const normalizedBunnyEnv: BunnyHostEnv = typeof bunnyEnv === 'string'
    ? { BUNNY_CDN_URL: bunnyEnv }
    : (bunnyEnv ?? {});
  const isTrustedHost = host === 'lh3.googleusercontent.com' || isAllowedBunnyHost(host, normalizedBunnyEnv);

  if (!isTrustedHost) return null;

  return `${safeOrigin}/_next/image?url=${encodeURIComponent(parsedCover.toString())}&w=${COVER_WIDTH}&q=75`;
}

/** An image the renderer can embed: fetched once, small, and inlined, so one bad cover cannot break the picture. */
export async function toImageDataUri(value: string): Promise<string> {
  const url = shareImageCoverUrl(value);
  if (!url) throw new Error('Cover has no allowed address');

  return fetchImageDataUri(url, 'Cover');
}

/**
 * Fetches a local static image asset from the site origin without resizing it through `/_next/image`,
 * avoiding runtime filesystem reads so OG routes work on Cloudflare Workers as well as Node.js.
 */
export async function toStaticAssetDataUri(pathname: string, origin: string = SITE_URL): Promise<string> {
  const safeOrigin = parseTrustedOrigin(origin);
  if (!safeOrigin) throw new Error('Static asset origin is not valid');
  if (
    !pathname.startsWith('/') ||
    pathname.startsWith('//') ||
    pathname.includes('..') ||
    pathname.includes('\\') ||
    /[?#\s]/.test(pathname)
  ) {
    throw new Error('Static asset path is not allowed');
  }

  return fetchImageDataUri(`${safeOrigin}${pathname}`, 'Static asset');
}

async function fetchImageDataUri(url: string, label: string): Promise<string> {
  // PNG, JPEG or GIF only: the optimizer would otherwise answer with WebP or AVIF, which the renderer cannot read.
  const response = await fetch(url, {
    headers: { Accept: 'image/png,image/jpeg,image/gif' },
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${label} failed: ${response.status}`);

  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!/^image\/(png|jpeg|gif)$/.test(type)) throw new Error(`${label} type not supported: ${type}`);

  const bytes = await readResponseBytesWithLimit(response, MAX_COVER_BYTES, label);
  return `data:${type};base64,${bytes.toString('base64')}`;
}

/**
 * Caches rendered OG PNG buffers in memory with a short TTL and coalesces concurrent renders
 * so cache-busting query strings (e.g. `?v=<rand>`) cannot trigger unbounded font/CPU amplification.
 */
export async function getCachedOgImageResponse(
  cacheKey: string,
  render: () => Promise<Response>,
  options: { cacheControl: string; ttlMs?: number },
): Promise<Response> {
  const ttlMs = options.ttlMs ?? OG_IMAGE_CACHE_TTL_MS;
  const cached = ogImageCache.get(cacheKey);
  if (cached) {
    return new Response(new Uint8Array(cached), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': options.cacheControl,
      },
    });
  }

  let pending = inFlightOgImages.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const rendered = await render();
      const bytes = new Uint8Array(await rendered.arrayBuffer());
      ogImageCache.set(cacheKey, bytes, ttlMs);
      return bytes;
    })();
    inFlightOgImages.set(cacheKey, pending);
  }

  try {
    const png = await pending;
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': options.cacheControl,
      },
    });
  } finally {
    if (inFlightOgImages.get(cacheKey) === pending) {
      inFlightOgImages.delete(cacheKey);
    }
  }
}

export type ShareImageColors = {
  background: string;
  ink: string;
  muted: string;
  navy: string;
  navyRaised: string;
  discount: string;
  /** The dark theme's discount colour, readable on navy. */
  discountOnNavy: string;
  linkOnNavy: string;
};

/**
 * Static mirror of the theme tokens in `src/app/globals.css` so OG routes do not read
 * the filesystem at runtime. Verified against `parseThemeColors(globals.css)` in unit tests.
 */
export const SHARE_IMAGE_THEME_COLORS: ShareImageColors = {
  background: '#ffffff',
  ink: '#0f172a',
  muted: '#475569',
  navy: '#0b1526',
  navyRaised: '#13223b',
  discount: '#c2410c',
  discountOnNavy: '#fdba74',
  linkOnNavy: '#38bdf8',
};

/**
 * The theme colours the share image uses, read from globals.css: the renderer has no CSS variables, and
 * reading the tokens keeps the picture in step with the site. Throws when a token is missing.
 */
export function parseThemeColors(css: string): ShareImageColors {
  const values = (name: string) => [...css.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6});`, 'g'))].map((match) => match[1]);
  const first = (name: string) => {
    const value = values(name)[0];
    if (!value) throw new Error(`Theme token --${name} not found`);
    return value;
  };
  const discounts = values('discount');
  if (discounts.length < 2) throw new Error('Theme token --discount needs a light and a dark value');
  return {
    background: first('color-background'),
    ink: first('color-text-primary'),
    muted: first('color-text-secondary'),
    navy: first('navy'),
    navyRaised: first('navy-raised'),
    discount: discounts[0],
    discountOnNavy: discounts[1],
    linkOnNavy: first('link-inverse'),
  };
}
