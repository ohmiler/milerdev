import { describe, expect, it } from 'vitest';

import { googleFontCssUrl, readFontFileUrl } from '@/lib/sale/share-image';

describe('share image font', () => {
  it('asks Google Fonts for only the characters the picture uses', () => {
    const url = new URL(googleFontCssUrl('Anuphan', 700, 'ลด 50% ลด'));

    expect(url.origin + url.pathname).toBe('https://fonts.googleapis.com/css2');
    expect(url.searchParams.get('family')).toBe('Anuphan:wght@700');
    expect(url.searchParams.get('text')).toBe('ลด 50%');
  });

  it('reads the TrueType file the stylesheet points at, and nothing else', () => {
    const css = "@font-face {\n  font-family: 'Anuphan';\n  src: url(https://fonts.gstatic.com/l/font?kit=abc) format('truetype');\n}";

    expect(readFontFileUrl(css)).toBe('https://fonts.gstatic.com/l/font?kit=abc');
    expect(readFontFileUrl("src: url(https://fonts.gstatic.com/x.woff2) format('woff2');")).toBeNull();
  });
});

describe('share image colours', () => {
  it('takes the page, text, navy, discount and link colours from the theme tokens in globals.css', async () => {
    const { readFileSync } = await import('node:fs');
    const { parseThemeColors } = await import('@/lib/sale/share-image');
    const colors = parseThemeColors(readFileSync('src/app/globals.css', 'utf8'));

    expect(colors).toEqual({ background: '#ffffff', ink: '#0f172a', muted: '#475569', navy: '#0b1526', navyRaised: '#13223b', discount: '#c2410c', discountOnNavy: '#fdba74', linkOnNavy: '#38bdf8' });
  });

  it('refuses a theme without the tokens it needs', async () => {
    const { parseThemeColors } = await import('@/lib/sale/share-image');
    expect(() => parseThemeColors('--navy: #000000;')).toThrow('--discount');
    expect(() => parseThemeColors('--discount: #111111; --discount: #222222; --color-background: #ffffff;')).toThrow('--color-text-primary');
  });
});

describe('share image covers', () => {
  it('sends a cover on an optimizer host through the site\'s image optimizer at a small width', async () => {
    const { shareImageCoverUrl } = await import('@/lib/sale/share-image');
    const url = new URL(shareImageCoverUrl('https://milerdev.b-cdn.net/courses/html.png', 'https://milerdev.com')!);

    expect(url.origin + url.pathname).toBe('https://milerdev.com/_next/image');
    expect(url.searchParams.get('url')).toBe('https://milerdev.b-cdn.net/courses/html.png');
    expect(url.searchParams.get('w')).toBe('384');
  });

  it('fetches any other cover as it is, and has nothing to fetch without one', async () => {
    const { shareImageCoverUrl } = await import('@/lib/sale/share-image');

    expect(shareImageCoverUrl('https://example.com/cover.png', 'https://milerdev.com')).toBe('https://example.com/cover.png');
    expect(shareImageCoverUrl('', 'https://milerdev.com')).toBeNull();
  });
});
