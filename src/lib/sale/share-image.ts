import 'server-only';

import { SITE_URL } from '@/lib/content/seo';
import { resolveCoverImage } from '@/lib/courses/cover-image';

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
  return css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:opentype|truetype)'\)/)?.[1] ?? null;
}

export async function loadGoogleFont(family: string, weight: number, text: string): Promise<ArrayBuffer> {
  const cssResponse = await fetch(googleFontCssUrl(family, weight, text));
  if (!cssResponse.ok) throw new Error(`Font stylesheet failed: ${cssResponse.status}`);
  const fontUrl = readFontFileUrl(await cssResponse.text());
  if (!fontUrl) throw new Error('Font stylesheet named no TrueType file');
  const fontResponse = await fetch(fontUrl);
  if (!fontResponse.ok) throw new Error(`Font file failed: ${fontResponse.status}`);
  return fontResponse.arrayBuffer();
}

// Uploaded covers can be several megabytes. The renderer embeds images in an SVG that libvips refuses past
// about 10 MB ("Buffer size limit exceeded"), so each cover goes through the site's image optimizer first.
const COVER_WIDTH = 384;
const MAX_COVER_BYTES = 1_500_000;

/** Where to fetch a cover for the share image: resized by the site's image optimizer when its host allows it. */
export function shareImageCoverUrl(value: string, origin: string = SITE_URL): string | null {
  const cover = resolveCoverImage(value);
  if (!cover) return null;
  if (cover.optimized) return `${origin}/_next/image?url=${encodeURIComponent(cover.src)}&w=${COVER_WIDTH}&q=75`;
  return cover.src.startsWith('/') ? `${origin}${cover.src}` : cover.src;
}

/** An image the renderer can embed: fetched once, small, and inlined, so one bad cover cannot break the picture. */
export async function toImageDataUri(value: string): Promise<string> {
  const url = shareImageCoverUrl(value);
  if (!url) throw new Error('Cover has no address');
  // PNG, JPEG or GIF only: the optimizer would otherwise answer with WebP or AVIF, which the renderer cannot read.
  const response = await fetch(url, { headers: { Accept: 'image/png,image/jpeg,image/gif' }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Cover failed: ${response.status}`);
  const type = (response.headers.get('content-type') ?? '').split(';')[0];
  if (!/^image\/(png|jpeg|gif)$/.test(type)) throw new Error(`Cover type not supported: ${type}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_COVER_BYTES) throw new Error(`Cover too large: ${bytes.byteLength} bytes`);
  return `data:${type};base64,${bytes.toString('base64')}`;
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
