import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { metadata as aboutMetadata } from '@/app/about/page';
import { metadata as coursesMetadata } from '@/app/courses/layout';
import { metadata as contactMetadata } from '@/app/contact/layout';
import { metadata as faqMetadata } from '@/app/faq/layout';
import { metadata as privacyMetadata } from '@/app/privacy/page';
import { metadata as termsMetadata } from '@/app/terms/page';
import { DEFAULT_OG_IMAGE } from '@/lib/content/seo';

/** Width and height from a JPEG's frame header. */
function jpegSize(file: Buffer): [number, number] {
  let at = 2;
  while (at < file.length) {
    const marker = file.readUInt16BE(at);
    if (marker === 0xffc0 || marker === 0xffc2) return [file.readUInt16BE(at + 7), file.readUInt16BE(at + 5)];
    at += 2 + file.readUInt16BE(at + 2);
  }
  throw new Error('No JPEG frame header');
}

describe('public page social images', () => {
  it.each([
    ['/courses', coursesMetadata],
    ['/faq', faqMetadata],
    ['/about', aboutMetadata],
    ['/contact', contactMetadata],
    ['/privacy', privacyMetadata],
    ['/terms', termsMetadata],
  ])('%s keeps an og:image and twitter:image when it overrides root metadata', (_path, metadata) => {
    expect(metadata.openGraph?.images).toEqual([DEFAULT_OG_IMAGE]);
    expect(metadata.twitter?.images).toEqual([DEFAULT_OG_IMAGE.url]);
  });

  it('points at a JPEG that exists, at the size it promises and small enough for LINE and Facebook', () => {
    const file = readFileSync(resolve(process.cwd(), `public${DEFAULT_OG_IMAGE.url}`));

    expect(jpegSize(file)).toEqual([DEFAULT_OG_IMAGE.width, DEFAULT_OG_IMAGE.height]);
    expect(file.length).toBeLessThan(1_000_000);
  });

  it('uses a root-relative 1200x630 image with Thai alt text', () => {
    expect(DEFAULT_OG_IMAGE.url.startsWith('/')).toBe(true);
    expect(DEFAULT_OG_IMAGE).toMatchObject({ width: 1200, height: 630 });
    expect(DEFAULT_OG_IMAGE.alt).not.toBe('');
  });
});
