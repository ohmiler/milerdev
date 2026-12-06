import { describe, expect, it } from 'vitest';

import { matchesImageSignature } from '@/lib/media/image-signature';

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const GIF87A_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 0x01, 0x00]);
const GIF89A_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46,
  0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50,
]);

describe('matchesImageSignature', () => {
  it('accepts valid magic bytes for supported image MIME types', () => {
    expect(matchesImageSignature(JPEG_BYTES, 'image/jpeg')).toBe(true);
    expect(matchesImageSignature(JPEG_BYTES, 'image/jpg')).toBe(true);
    expect(matchesImageSignature(JPEG_BYTES, ' IMAGE/JPEG ')).toBe(true);
    expect(matchesImageSignature(PNG_BYTES, 'image/png')).toBe(true);
    expect(matchesImageSignature(GIF87A_BYTES, 'image/gif')).toBe(true);
    expect(matchesImageSignature(GIF89A_BYTES, 'image/gif')).toBe(true);
    expect(matchesImageSignature(WEBP_BYTES, 'image/webp')).toBe(true);
  });

  it('rejects mismatched MIME types and spoofed payloads', () => {
    const htmlPayload = new TextEncoder().encode('<html><script>alert(1)</script></html>');
    const svgPayload = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const riffAviPayload = new Uint8Array([
      0x52, 0x49, 0x46, 0x46,
      0x00, 0x00, 0x00, 0x00,
      0x41, 0x56, 0x49, 0x20,
    ]);

    expect(matchesImageSignature(PNG_BYTES, 'image/jpeg')).toBe(false);
    expect(matchesImageSignature(JPEG_BYTES, 'image/png')).toBe(false);
    expect(matchesImageSignature(htmlPayload, 'image/jpeg')).toBe(false);
    expect(matchesImageSignature(svgPayload, 'image/svg+xml')).toBe(false);
    expect(matchesImageSignature(riffAviPayload, 'image/webp')).toBe(false);
  });

  it('rejects truncated buffers and unsupported MIME types', () => {
    expect(matchesImageSignature(new Uint8Array([0xff, 0xd8]), 'image/jpeg')).toBe(false);
    expect(matchesImageSignature(PNG_BYTES.slice(0, 7), 'image/png')).toBe(false);
    expect(matchesImageSignature(GIF89A_BYTES.slice(0, 5), 'image/gif')).toBe(false);
    expect(matchesImageSignature(WEBP_BYTES.slice(0, 11), 'image/webp')).toBe(false);
    expect(matchesImageSignature(new Uint8Array([]), 'image/png')).toBe(false);
    expect(matchesImageSignature(PNG_BYTES, 'application/octet-stream')).toBe(false);
  });
});
