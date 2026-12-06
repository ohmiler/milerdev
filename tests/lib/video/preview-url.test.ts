import { describe, expect, it } from 'vitest';

import {
  detectVideoType,
  extractVimeoVideoInfo,
  extractYouTubeVideoId,
  isBunnyEmbedUrl,
  isSignedBunnyUrlExpiring,
  normalizePreviewVideoUrl,
  resolveVideoEmbedUrl,
} from '@/lib/video/preview-url';

const SAMPLE_GUID = 'b7bdef9b-1234-4567-89ab-cdef01234567';

describe('preview video URL parsing and normalization', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?si=share123&v=dQw4w9WgXcQ&t=30s', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?list=PL123&v=dQw4w9WgXcQ#t=10', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?si=share123', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ/', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ#t=42', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/live/dQw4w9WgXcQ?si=abc', 'dQw4w9WgXcQ'],
    ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('extracts YouTube video ID from %s', (url, expectedId) => {
    expect(extractYouTubeVideoId(url)).toBe(expectedId);
  });

  it.each([
    'https://www.youtube.com/watch?si=share123',
    'https://www.youtube.com/channel/UC123456',
    'https://evil.example/youtube.com/watch?v=dQw4w9WgXcQ',
    'javascript:alert(1)',
    '   ',
  ])('rejects invalid or spoofed YouTube input %s', (url) => {
    expect(extractYouTubeVideoId(url)).toBeNull();
  });

  it.each([
    ['https://vimeo.com/123456', { videoId: '123456' }],
    ['https://vimeo.com/123456/a1b2c3d4e5', { videoId: '123456', hash: 'a1b2c3d4e5' }],
    ['https://player.vimeo.com/video/123456?h=a1b2c3d4e5&badge=0', { videoId: '123456', hash: 'a1b2c3d4e5' }],
    ['https://vimeo.com/manage/videos/123456/a1b2c3d4e5', { videoId: '123456', hash: 'a1b2c3d4e5' }],
    ['https://vimeo.com/channels/staffpicks/123456', { videoId: '123456' }],
  ])('extracts Vimeo video info from %s', (url, expected) => {
    expect(extractVimeoVideoInfo(url)).toEqual(expected);
  });

  it('resolves Bunny, YouTube, and Vimeo embed URLs with autoplay and privacy options', () => {
    expect(
      resolveVideoEmbedUrl(
        `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}?token=abc&expires=1999999999`,
        undefined,
        true,
      ),
    ).toBe(`https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}?token=abc&expires=1999999999&autoplay=true`);

    expect(
      resolveVideoEmbedUrl(
        `https://iframe.mediadelivery.net/play/592809/${SAMPLE_GUID}`,
        undefined,
        true,
      ),
    ).toBe(`https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}?autoplay=true`);

    expect(
      resolveVideoEmbedUrl(
        `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}`,
        undefined,
        false,
      ),
    ).toBe(`https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}`);

    expect(
      resolveVideoEmbedUrl('https://www.youtube.com/watch?si=abc&v=dQw4w9WgXcQ#t=10', undefined, true),
    ).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0');

    expect(
      resolveVideoEmbedUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ', undefined, false),
    ).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');

    expect(
      resolveVideoEmbedUrl('https://vimeo.com/123456/a1b2c3d4e5', undefined, true),
    ).toBe('https://player.vimeo.com/video/123456?dnt=1&h=a1b2c3d4e5&autoplay=1');
  });

  it.each([
    '',
    '   ',
    '/courses/nextjs',
    'javascript:alert(1)',
    'data:text/html,<h1>hi</h1>',
    'not a url',
    'https://evil.example/embed/phishing',
    'http://127.0.0.1:8080/internal',
    'https://www.youtube.com/channel/UC123',
    'https://vimeo.com/channels/staffpicks',
  ])('returns null instead of embedding unsafe, arbitrary, or unparseable URL %s', (input) => {
    expect(resolveVideoEmbedUrl(input, undefined, true)).toBeNull();
    expect(resolveVideoEmbedUrl(input, '592809', true)).toBeNull();
  });

  it.each([
    [`  ${SAMPLE_GUID}  `, SAMPLE_GUID],
    [`https://iframe.mediadelivery.net/play/592809/${SAMPLE_GUID}`, `https://iframe.mediadelivery.net/play/592809/${SAMPLE_GUID}`],
    [`https://vz-demo.b-cdn.net/${SAMPLE_GUID}/playlist.m3u8`, `https://vz-demo.b-cdn.net/${SAMPLE_GUID}/playlist.m3u8`],
    ['  https://www.youtube.com/watch?si=1&v=dQw4w9WgXcQ  ', 'https://www.youtube.com/watch?si=1&v=dQw4w9WgXcQ'],
    ['youtu.be/dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ'],
    ['https://vimeo.com/123456/a1b2c3d4e5', 'https://vimeo.com/123456/a1b2c3d4e5'],
  ])('normalizes supported admin preview video URL %s', (input, expected) => {
    expect(normalizePreviewVideoUrl(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    '',
    '   ',
    '/courses/self',
    'javascript:alert(1)',
    'https://example.com/video.mp4',
    `http://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}`,
    'https://iframe.mediadelivery.net/embed/592809/not-a-guid',
    'https://www.youtube.com/watch?si=only',
    'https://vimeo.com/about',
  ])('rejects unsupported admin preview video input %s', (input) => {
    expect(normalizePreviewVideoUrl(input)).toBeNull();
  });

  it('detects Bunny embeds and expiring signed Bunny URLs', () => {
    const nowMs = 1_700_000_000_000;
    const nowSeconds = Math.floor(nowMs / 1000);
    const freshUrl = `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}?token=abc&expires=${nowSeconds + 1800}`;
    const nearExpiryUrl = `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}?token=abc&expires=${nowSeconds + 120}`;
    const expiredUrl = `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}?token=abc&expires=${nowSeconds - 10}`;
    const unsignedUrl = `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}`;

    expect(detectVideoType(freshUrl)).toBe('bunny');
    expect(isBunnyEmbedUrl(freshUrl)).toBe(true);
    expect(isBunnyEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(false);

    expect(isSignedBunnyUrlExpiring(freshUrl, nowMs)).toBe(false);
    expect(isSignedBunnyUrlExpiring(nearExpiryUrl, nowMs)).toBe(true);
    expect(isSignedBunnyUrlExpiring(expiredUrl, nowMs)).toBe(true);
    expect(isSignedBunnyUrlExpiring(unsignedUrl, nowMs)).toBe(false);
    expect(isSignedBunnyUrlExpiring('https://youtu.be/dQw4w9WgXcQ?expires=1', nowMs)).toBe(false);
  });
});
