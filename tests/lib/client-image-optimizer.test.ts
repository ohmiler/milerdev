// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  computeTargetDimensions,
  optimizeImageForUpload,
  replaceExtensionWithWebp,
} from '@/lib/media/client-image-optimizer';

describe('client-image-optimizer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('computeTargetDimensions', () => {
    it('scales oversized 16:9 covers down to maxWidth preserving aspect ratio', () => {
      expect(computeTargetDimensions(2738, 1536, 1280, 1280)).toEqual({
        width: 1280,
        height: 718,
        resized: true,
      });
    });

    it('never upscales images already within bounds', () => {
      expect(computeTargetDimensions(800, 450, 1280, 1280)).toEqual({
        width: 800,
        height: 450,
        resized: false,
      });
    });

    it('scales tall portrait images down to maxHeight', () => {
      expect(computeTargetDimensions(1000, 2560, 1280, 1280)).toEqual({
        width: 500,
        height: 1280,
        resized: true,
      });
    });
  });

  describe('replaceExtensionWithWebp', () => {
    it('replaces existing extensions and handles files without extensions', () => {
      expect(replaceExtensionWithWebp('course-cover.png')).toBe('course-cover.webp');
      expect(replaceExtensionWithWebp('hero.v2.JPG')).toBe('hero.v2.webp');
      expect(replaceExtensionWithWebp('banner')).toBe('banner.webp');
      expect(replaceExtensionWithWebp('   ')).toBe('upload.webp');
    });
  });

  describe('optimizeImageForUpload', () => {
    it('returns GIF files untouched so animated GIFs are preserved', async () => {
      const gif = new File([new Uint8Array([0x47, 0x49, 0x46])], 'anim.gif', { type: 'image/gif' });
      const result = await optimizeImageForUpload(gif);
      expect(result).toBe(gif);
    });

    it('downscales and converts oversized PNG files to WebP', async () => {
      const close = vi.fn();
      vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({
        width: 2738,
        height: 1536,
        close,
      }));

      const drawImage = vi.fn();
      const origCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
        if (tagName === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext: () => ({ drawImage }),
            toBlob: (cb: (blob: Blob | null) => void) => {
              cb(new Blob([new Uint8Array(120)], { type: 'image/webp' }));
            },
          } as unknown as HTMLCanvasElement;
        }
        return origCreateElement(tagName);
      }) as typeof document.createElement);

      const original = new File([new Uint8Array(5000)], 'big-cover.png', {
        type: 'image/png',
        lastModified: 1700000000000,
      });

      const result = await optimizeImageForUpload(original);

      expect(result).not.toBe(original);
      expect(result.name).toBe('big-cover.webp');
      expect(result.type).toBe('image/webp');
      expect(result.size).toBe(120);
      expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1280, 718);
      expect(close).toHaveBeenCalledTimes(1);
    });

    it('falls back to the original file when canvas encoding returns a larger non-resized blob', async () => {
      vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({
        width: 640,
        height: 360,
        close: vi.fn(),
      }));

      const origCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
        if (tagName === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext: () => ({ drawImage: vi.fn() }),
            toBlob: (cb: (blob: Blob | null) => void) => {
              cb(new Blob([new Uint8Array(2000)], { type: 'image/webp' }));
            },
          } as unknown as HTMLCanvasElement;
        }
        return origCreateElement(tagName);
      }) as typeof document.createElement);

      const original = new File([new Uint8Array(1000)], 'already-small.webp', { type: 'image/webp' });
      const result = await optimizeImageForUpload(original);
      expect(result).toBe(original);
    });

    it('falls back gracefully when decoding fails', async () => {
      vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode failed')));
      const original = new File([new Uint8Array(500)], 'broken.png', { type: 'image/png' });
      const result = await optimizeImageForUpload(original);
      expect(result).toBe(original);
    });
  });
});
