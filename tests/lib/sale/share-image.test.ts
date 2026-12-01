import { describe, expect, it } from 'vitest';

import { googleFontCssUrl, readFontFileUrl } from '@/lib/sale/share-image';

describe('share image font', () => {
  it('asks Google Fonts for only the characters the picture uses', () => {
    const url = new URL(googleFontCssUrl('Prompt', 800, 'ลด 50% ลด'));

    expect(url.origin + url.pathname).toBe('https://fonts.googleapis.com/css2');
    expect(url.searchParams.get('family')).toBe('Prompt:wght@800');
    expect(url.searchParams.get('text')).toBe('ลด 50%');
  });

  it('reads the TrueType file the stylesheet points at, and nothing else', () => {
    const css = "@font-face {\n  font-family: 'Prompt';\n  src: url(https://fonts.gstatic.com/l/font?kit=abc) format('truetype');\n}";

    expect(readFontFileUrl(css)).toBe('https://fonts.gstatic.com/l/font?kit=abc');
    expect(readFontFileUrl("src: url(https://fonts.gstatic.com/x.woff2) format('woff2');")).toBeNull();
  });
});
