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

// Uploaded covers can be several megabytes, and are WebP, which the renderer draws as nothing. Each one is made
// small and turned into JPEG or PNG first: by Cloudflare Images on Workers, by the Next.js optimizer on Node.js.
const COVER_WIDTH = 384;
const COVER_QUALITY = 75;
export const MAX_COVER_BYTES = 1_500_000;
export const MAX_COVER_SOURCE_BYTES = 10 * 1024 * 1024;

/** The bindings from cloudflare.config.ts these pictures use. `worker/index.ts` sets them; Node.js has none. */
type WorkerServices = {
  ASSETS?: { fetch(input: string, init?: RequestInit): Promise<Response> };
  IMAGES?: {
    input(stream: ReadableStream<Uint8Array>): {
      transform(options: { width: number }): {
        output(options: { format: 'image/jpeg'; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
};

function workerServices(): WorkerServices {
  return (globalThis as typeof globalThis & { __cloudflareEnv?: WorkerServices }).__cloudflareEnv ?? {};
}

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

function currentBunnyEnv(): BunnyHostEnv {
  return { BUNNY_CDN_URL: process.env.BUNNY_CDN_URL, BUNNY_CDN_HOSTNAME: process.env.BUNNY_CDN_HOSTNAME };
}

/**
 * The cover's own address, strictly limited to local `/` paths and trusted Bunny CDN (`BUNNY_CDN_URL` /
 * `BUNNY_CDN_HOSTNAME`) or `lh3.googleusercontent.com` hosts, so server-side fetch never hits arbitrary or
 * internal hosts.
 */
function trustedCoverSource(
  value: string,
  bunnyEnv: string | BunnyHostEnv | undefined,
): { src: string; optimized: boolean } | null {
  const cover = resolveCoverImage(value);
  if (!cover) return null;

  if (cover.src.startsWith('/')) return { src: cover.src, optimized: cover.optimized };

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

  return { src: parsedCover.toString(), optimized: true };
}

/** Where Node.js fetches a cover for the share image: a trusted source, through the site's image optimizer. */
export function shareImageCoverUrl(
  value: string,
  origin: string = SITE_URL,
  bunnyEnv: string | BunnyHostEnv | undefined = currentBunnyEnv(),
): string | null {
  const safeOrigin = parseTrustedOrigin(origin);
  if (!safeOrigin) return null;

  const source = trustedCoverSource(value, bunnyEnv);
  if (!source) return null;

  return source.optimized
    ? `${safeOrigin}/_next/image?url=${encodeURIComponent(source.src)}&w=${COVER_WIDTH}&q=${COVER_QUALITY}`
    : `${safeOrigin}${source.src}`;
}

/** An image the renderer can embed: fetched once, small, and inlined, so one bad cover cannot break the picture. */
export async function toImageDataUri(value: string): Promise<string> {
  const { IMAGES } = workerServices();
  if (IMAGES) return convertCoverOnWorker(value, IMAGES);

  const url = shareImageCoverUrl(value);
  if (!url) throw new Error('Cover has no allowed address');

  return readImageDataUri(await fetchImage(url), 'Cover');
}

/** The Worker's `/_next/image` answers 400 for a cover on the CDN, so the cover is fetched and converted here. */
async function convertCoverOnWorker(value: string, images: NonNullable<WorkerServices['IMAGES']>): Promise<string> {
  const source = trustedCoverSource(value, currentBunnyEnv());
  if (!source) throw new Error('Cover has no allowed address');

  const original = await fetchImage(source.src.startsWith('/') ? `${SITE_URL}${source.src}` : source.src);
  if (!original.ok) throw new Error(`Cover failed: ${original.status}`);

  const bytes = await readResponseBytesWithLimit(original, MAX_COVER_SOURCE_BYTES, 'Cover source');
  const converted = await images
    .input(new Blob([new Uint8Array(bytes)]).stream())
    .transform({ width: COVER_WIDTH })
    .output({ format: 'image/jpeg', quality: COVER_QUALITY });
  return readImageDataUri(converted.response(), 'Cover');
}

/**
 * A static image of the site, at its own size: no runtime filesystem reads, so OG routes work on Cloudflare
 * Workers as well as Node.js.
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

  return readImageDataUri(await fetchImage(`${safeOrigin}${pathname}`), 'Static asset');
}

/**
 * On Workers a file of the site itself comes from the assets binding: a request from the live Worker to its own
 * domain fails, which left the share pictures without photos.
 */
async function fetchImage(url: string): Promise<Response> {
  const { ASSETS } = workerServices();
  const init: RequestInit = {
    // PNG, JPEG or GIF only: the optimizer would otherwise answer with WebP or AVIF, which the renderer cannot read.
    headers: { Accept: 'image/png,image/jpeg,image/gif' },
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  };
  return ASSETS && new URL(url).origin === new URL(SITE_URL).origin ? ASSETS.fetch(url, init) : fetch(url, init);
}

async function readImageDataUri(response: Response, label: string): Promise<string> {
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
  navy: string;
  navyRaised: string;
  /** The running promotion's colour, readable on navy. */
  promoOnNavy: string;
  /** "DE>" in the wordmark. */
  brandCyan: string;
};

/**
 * Static mirror of the theme tokens in `src/app/globals.css` so OG routes do not read
 * the filesystem at runtime. Verified against `parseThemeColors(globals.css)` in unit tests.
 */
export const SHARE_IMAGE_THEME_COLORS: ShareImageColors = {
  navy: '#05070b',
  navyRaised: '#10161f',
  promoOnNavy: '#ffc24a',
  brandCyan: '#00abff',
};

/**
 * The theme colours the share image uses, read from globals.css: the renderer has no CSS variables, and
 * reading the tokens keeps the picture in step with the site. Throws when a token is missing.
 */
export function parseThemeColors(css: string): ShareImageColors {
  const first = (name: string) => {
    const value = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6});`))?.[1];
    if (!value) throw new Error(`Theme token --${name} not found`);
    return value;
  };
  return {
    navy: first('navy'),
    navyRaised: first('navy-raised'),
    promoOnNavy: first('promo-inverse'),
    brandCyan: first('brand-cyan'),
  };
}
