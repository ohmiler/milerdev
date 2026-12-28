import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearShareImageCaches,
  getCachedOgImageResponse,
  googleFontCssUrl,
  isTrustedGoogleFontUrl,
  loadGoogleFont,
  MAX_COVER_BYTES,
  MAX_COVER_SOURCE_BYTES,
  parseThemeColors,
  readFontFileUrl,
  SHARE_IMAGE_THEME_COLORS,
  shareImageCoverUrl,
  toImageDataUri,
  toStaticAssetDataUri,
} from '@/lib/sale/share-image';

describe('share image font', () => {
  beforeEach(() => {
    clearShareImageCaches();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it('allows only HTTPS fonts.gstatic.com URLs without credentials or custom ports', () => {
    expect(isTrustedGoogleFontUrl('https://fonts.gstatic.com/l/font?kit=abc')).toBe(true);
    expect(isTrustedGoogleFontUrl('http://fonts.gstatic.com/l/font?kit=abc')).toBe(false);
    expect(isTrustedGoogleFontUrl('https://evil.example/font.ttf')).toBe(false);
    expect(isTrustedGoogleFontUrl('https://fonts.gstatic.com.evil.example/font.ttf')).toBe(false);
    expect(isTrustedGoogleFontUrl('https://fonts.gstatic.com:8443/font.ttf')).toBe(false);
    expect(isTrustedGoogleFontUrl('https://user:pass@fonts.gstatic.com/font.ttf')).toBe(false);
  });

  it('rejects untrusted font URLs parsed from CSS and fetches with redirect: error + timeout', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        "@font-face { src: url(https://169.254.169.254/latest/meta-data) format('truetype'); }",
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(loadGoogleFont('Anuphan', 600, 'abc')).rejects.toThrow('fonts.gstatic.com');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
  });

  it('caches loaded Google Fonts in memory and coalesces concurrent requests', async () => {
    const fontPayload = new Uint8Array([0x00, 0x01, 0x00, 0x00]);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      void _init;
      const url = String(input);
      if (url.startsWith('https://fonts.googleapis.com/')) {
        return new Response(
          "@font-face { src: url(https://fonts.gstatic.com/l/font?kit=ok) format('truetype'); }",
          { status: 200 },
        );
      }
      return new Response(fontPayload, { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      loadGoogleFont('Anuphan', 700, 'MilerDev'),
      loadGoogleFont('Anuphan', 700, 'veDreMil'),
    ]);
    const third = await loadGoogleFont('Anuphan', 700, 'MilerDev');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Uint8Array(first)).toEqual(fontPayload);
    expect(new Uint8Array(second)).toEqual(fontPayload);
    expect(new Uint8Array(third)).toEqual(fontPayload);
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
  });
});

describe('share image colours', () => {
  it('takes the navy, promotion and wordmark colours from the theme tokens in globals.css', async () => {
    const { readFileSync } = await import('node:fs');
    const colors = parseThemeColors(readFileSync('src/app/globals.css', 'utf8'));

    expect(colors).toEqual(SHARE_IMAGE_THEME_COLORS);
    expect(colors).toEqual({
      navy: '#05070b',
      navyRaised: '#10161f',
      promoOnNavy: '#ffc24a',
      brandCyan: '#00abff',
    });
  });

  it('refuses a theme without the tokens it needs', () => {
    expect(() => parseThemeColors('--navy: #000000;')).toThrow('--navy-raised');
    expect(() => parseThemeColors('--navy: #000000; --navy-raised: #111111;')).toThrow('--promo-inverse');
  });
});

describe('share image covers', () => {
  beforeEach(() => {
    clearShareImageCaches();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a cover on an allowlisted CDN host through the site image optimizer at a small width', () => {
    const url = new URL(shareImageCoverUrl('https://milerdev.b-cdn.net/courses/html.png', 'https://milerdev.com', undefined)!);

    expect(url.origin + url.pathname).toBe('https://milerdev.com/_next/image');
    expect(url.searchParams.get('url')).toBe('https://milerdev.b-cdn.net/courses/html.png');
    expect(url.searchParams.get('w')).toBe('384');
  });

  it('restricts remote covers to exact BUNNY_CDN_URL and BUNNY_CDN_HOSTNAME (supporting bare hostnames) and retains *.b-cdn.net for custom CDN domains', () => {
    expect(
      shareImageCoverUrl('https://myzone.b-cdn.net/cover.png', 'https://milerdev.com', 'myzone.b-cdn.net'),
    ).toContain('/_next/image?url=https%3A%2F%2Fmyzone.b-cdn.net%2Fcover.png');

    expect(
      shareImageCoverUrl('https://otherzone.b-cdn.net/cover.png', 'https://milerdev.com', 'https://myzone.b-cdn.net'),
    ).toBeNull();

    expect(
      shareImageCoverUrl('https://vz-stream.b-cdn.net/thumb.jpg', 'https://milerdev.com', {
        BUNNY_CDN_URL: 'myzone.b-cdn.net',
        BUNNY_CDN_HOSTNAME: 'vz-stream.b-cdn.net',
      }),
    ).toContain('/_next/image?url=https%3A%2F%2Fvz-stream.b-cdn.net%2Fthumb.jpg');

    expect(
      shareImageCoverUrl('https://legacy.b-cdn.net/cover.png', 'https://milerdev.com', {
        BUNNY_CDN_URL: 'https://cdn.milerdev.com',
      }),
    ).toContain('/_next/image?url=https%3A%2F%2Flegacy.b-cdn.net%2Fcover.png');

    expect(
      shareImageCoverUrl('https://cdn.milerdev.com/cover.png', 'https://milerdev.com', {
        BUNNY_CDN_URL: 'https://cdn.milerdev.com',
      }),
    ).toContain('/_next/image?url=https%3A%2F%2Fcdn.milerdev.com%2Fcover.png');
  });

  it('allows local site-relative paths and rejects arbitrary or internal external URLs (SSRF guard)', () => {
    expect(shareImageCoverUrl('/images/cover.png', 'https://milerdev.com', undefined)).toBe(
      'https://milerdev.com/_next/image?url=%2Fimages%2Fcover.png&w=384&q=75',
    );
    expect(shareImageCoverUrl('/images/cover.png?v=2', 'https://milerdev.com', undefined)).toBe(
      'https://milerdev.com/images/cover.png?v=2',
    );

    expect(shareImageCoverUrl('https://example.com/cover.png', 'https://milerdev.com', undefined)).toBeNull();
    expect(shareImageCoverUrl('http://127.0.0.1:8080/internal.png', 'https://milerdev.com', undefined)).toBeNull();
    expect(shareImageCoverUrl('https://169.254.169.254/latest/meta-data', 'https://milerdev.com', undefined)).toBeNull();
    expect(shareImageCoverUrl('http://milerdev.b-cdn.net/courses/html.png', 'https://milerdev.com', undefined)).toBeNull();
    expect(shareImageCoverUrl('', 'https://milerdev.com', undefined)).toBeNull();
  });

  it('rejects disallowed covers before calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(toImageDataUri('https://example.com/ssrf.png')).rejects.toThrow('Cover has no allowed address');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects oversized covers via Content-Length pre-check without reading body', async () => {
    const readSpy = vi.fn();
    const cancelSpy = vi.fn().mockResolvedValue(undefined);
    const stream = new ReadableStream<Uint8Array>(
      {
        pull() {
          readSpy();
        },
        cancel() {
          return cancelSpy();
        },
      },
      { highWaterMark: 0 },
    );
    const getReaderSpy = vi.spyOn(stream, 'getReader');
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: {
          'content-type': 'image/png',
          'content-length': String(MAX_COVER_BYTES + 1),
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(toImageDataUri('/images/cover.png')).rejects.toThrow('Cover too large');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
    expect(getReaderSpy).not.toHaveBeenCalled();
    expect(readSpy).not.toHaveBeenCalled();
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('aborts streaming covers immediately once streamed bytes exceed MAX_COVER_BYTES', async () => {
    let chunksPulled = 0;
    const cancelSpy = vi.fn().mockResolvedValue(undefined);
    const chunk = new Uint8Array(600_000);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        return cancelSpy();
      },
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { 'content-type': 'image/png' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(toImageDataUri('/images/cover.png')).rejects.toThrow('Cover too large');
    expect(chunksPulled).toBeLessThanOrEqual(4);
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('inlines valid cover images as base64 data URIs', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(pngBytes, {
        status: 200,
        headers: { 'content-type': 'image/png; charset=binary' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const uri = await toImageDataUri('/images/cover.png');
    expect(uri).toBe(`data:image/png;base64,${Buffer.from(pngBytes).toString('base64')}`);
  });

  it('fetches local static image assets without /_next/image and rejects unsafe paths', async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(jpegBytes, {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const uri = await toStaticAssetDataUri('/sponsors/hostinger/share-background.jpg', 'https://milerdev.com');
    expect(uri).toBe(`data:image/jpeg;base64,${Buffer.from(jpegBytes).toString('base64')}`);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://milerdev.com/sponsors/hostinger/share-background.jpg',
      expect.objectContaining({ redirect: 'error', signal: expect.any(AbortSignal) }),
    );

    await expect(toStaticAssetDataUri('//evil.example/a.jpg', 'https://milerdev.com')).rejects.toThrow('Static asset path');
    await expect(toStaticAssetDataUri('/sponsors/../secret.jpg', 'https://milerdev.com')).rejects.toThrow('Static asset path');
    await expect(toStaticAssetDataUri('/sponsors/bg.jpg?x=1', 'https://milerdev.com')).rejects.toThrow('Static asset path');
  });
});

describe('share image files on Cloudflare Workers', () => {
  const CDN_COVER = 'https://milerdev.b-cdn.net/courses/html.webp';
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const jpegDataUri = `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}`;
  const imageResponse = (bytes: Uint8Array<ArrayBuffer>, type: string) => new Response(bytes, { status: 200, headers: { 'content-type': type } });

  /** The bindings worker/index.ts puts on the global, with a converter that records what it was asked for. */
  function stubWorker(convert: () => Promise<Response> = async () => imageResponse(jpeg, 'image/jpeg')) {
    const received: { bytes: number[]; transform?: unknown; output?: unknown } = { bytes: [] };
    const assetsFetch = vi.fn<(url: string) => Promise<Response>>(async () => imageResponse(jpeg, 'image/jpeg'));
    const siteFetch = vi.fn<(url: string) => Promise<Response>>(async () => imageResponse(webp, 'image/webp'));
    vi.stubGlobal('fetch', siteFetch);
    vi.stubGlobal('__cloudflareEnv', {
      ASSETS: { fetch: assetsFetch },
      IMAGES: {
        input: (stream: ReadableStream<Uint8Array>) => ({
          transform: (transform: unknown) => ({
            output: async (output: unknown) => {
              received.bytes = [...new Uint8Array(await new Response(stream as ReadableStream<Uint8Array<ArrayBuffer>>).arrayBuffer())];
              Object.assign(received, { transform, output });
              const response = await convert();
              return { response: () => response };
            },
          }),
        }),
      },
    });
    return { received, assetsFetch, siteFetch };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches a WebP cover from the CDN itself and turns it into a small JPEG', async () => {
    const { received, assetsFetch, siteFetch } = stubWorker();

    await expect(toImageDataUri(CDN_COVER)).resolves.toBe(jpegDataUri);

    expect(siteFetch.mock.calls.map(([url]) => url)).toEqual([CDN_COVER]);
    expect(assetsFetch).not.toHaveBeenCalled();
    expect(received).toEqual({ bytes: [...webp], transform: { width: 384 }, output: { format: 'image/jpeg', quality: 75 } });
  });

  it('reads files of the site from the assets binding, never by calling its own domain', async () => {
    const { assetsFetch, siteFetch } = stubWorker();

    await expect(toStaticAssetDataUri('/sponsors/hostinger/share-background.jpg')).resolves.toBe(jpegDataUri);
    await expect(toImageDataUri('/images/cover.png')).resolves.toBe(jpegDataUri);

    expect(assetsFetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/sponsors/hostinger/share-background.jpg',
      '/images/cover.png',
    ]);
    expect(siteFetch).not.toHaveBeenCalled();
  });

  it('still refuses a cover on a host that is not allowed, before any request', async () => {
    const { assetsFetch, siteFetch } = stubWorker();

    await expect(toImageDataUri('https://169.254.169.254/latest/meta-data')).rejects.toThrow('Cover has no allowed address');
    expect(siteFetch).not.toHaveBeenCalled();
    expect(assetsFetch).not.toHaveBeenCalled();
  });

  it('refuses a cover that is too large to convert, is missing, or that the converter cannot read', async () => {
    const { siteFetch, received } = stubWorker(async () => { throw new Error('IMAGES_TRANSFORM_ERROR 9422'); });

    siteFetch.mockResolvedValueOnce(new Response(webp, { status: 200, headers: { 'content-length': String(MAX_COVER_SOURCE_BYTES + 1) } }));
    await expect(toImageDataUri(CDN_COVER)).rejects.toThrow('Cover source too large');

    siteFetch.mockResolvedValueOnce(new Response('gone', { status: 404 }));
    await expect(toImageDataUri(CDN_COVER)).rejects.toThrow('Cover failed: 404');
    expect(received.transform).toBeUndefined();

    await expect(toImageDataUri(CDN_COVER)).rejects.toThrow('9422');
  });
});

describe('OG image buffer cache', () => {
  beforeEach(() => {
    clearShareImageCaches();
  });

  it('reuses rendered PNG buffers across repeated and concurrent requests', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const render = vi.fn(async () => new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } }));

    const [first, second] = await Promise.all([
      getCachedOgImageResponse('og:sale', render, { cacheControl: 'public, max-age=3600' }),
      getCachedOgImageResponse('og:sale', render, { cacheControl: 'public, max-age=3600' }),
    ]);
    const third = await getCachedOgImageResponse('og:sale', render, { cacheControl: 'public, max-age=3600' });

    expect(render).toHaveBeenCalledTimes(1);
    expect(first.headers.get('Content-Type')).toBe('image/png');
    expect(first.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(pngBytes);
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(pngBytes);
    expect(new Uint8Array(await third.arrayBuffer())).toEqual(pngBytes);
  });
});
