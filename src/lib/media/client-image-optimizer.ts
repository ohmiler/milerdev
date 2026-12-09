// Client-side image resizer and WebP encoder run before Admin uploads so large PNG/JPEG
// covers arrive compact on Bunny Storage even without an external image optimizer.

export interface ClientImageOptimizationOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
}

export const DEFAULT_UPLOAD_IMAGE_MAX_WIDTH = 1280;
export const DEFAULT_UPLOAD_IMAGE_MAX_HEIGHT = 1280;
export const DEFAULT_UPLOAD_IMAGE_QUALITY = 0.85;

/** Computes target dimensions fitting inside maxWidth x maxHeight without upscaling. */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxWidth: number = DEFAULT_UPLOAD_IMAGE_MAX_WIDTH,
  maxHeight: number = DEFAULT_UPLOAD_IMAGE_MAX_HEIGHT,
): { width: number; height: number; resized: boolean } {
  if (width <= 0 || height <= 0) {
    return { width, height, resized: false };
  }
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  if (scale >= 1) {
    return { width, height, resized: false };
  }
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    resized: true,
  };
}

/** Replaces an image filename extension with `.webp` (or appends it if absent). */
export function replaceExtensionWithWebp(fileName: string): string {
  const trimmed = fileName.trim();
  if (!trimmed) return 'upload.webp';
  const dotIndex = trimmed.lastIndexOf('.');
  if (dotIndex <= 0) return `${trimmed}.webp`;
  return `${trimmed.slice(0, dotIndex)}.webp`;
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedImage | null> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  }

  if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Failed to decode image'));
      element.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    return null;
  }
}

/**
 * Resizes and encodes JPG/PNG/WebP images to WebP in the browser before upload.
 * Keeps GIFs intact and gracefully falls back to the original file if canvas/WebP
 * encoding is unavailable or produces a larger result without resizing.
 */
export async function optimizeImageForUpload(
  file: File,
  options: ClientImageOptimizationOptions = {},
): Promise<File> {
  if (typeof document === 'undefined') return file;
  if (file.type === 'image/gif') return file;
  if (!file.type.startsWith('image/')) return file;

  const maxWidth = options.maxWidth ?? DEFAULT_UPLOAD_IMAGE_MAX_WIDTH;
  const maxHeight = options.maxHeight ?? DEFAULT_UPLOAD_IMAGE_MAX_HEIGHT;
  const quality = options.quality ?? DEFAULT_UPLOAD_IMAGE_QUALITY;

  let decoded: DecodedImage | null = null;
  try {
    decoded = await decodeImageFile(file);
    if (!decoded || decoded.width <= 0 || decoded.height <= 0) {
      return file;
    }

    const target = computeTargetDimensions(decoded.width, decoded.height, maxWidth, maxHeight);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;

    const context = canvas.getContext('2d');
    if (!context) return file;

    context.drawImage(decoded.source, 0, 0, target.width, target.height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/webp', quality);
    });

    if (!blob || blob.type !== 'image/webp' || blob.size === 0) {
      return file;
    }

    // Keep the optimized file if it is smaller, or if we had to downscale oversized dimensions.
    if (!target.resized && blob.size >= file.size) {
      return file;
    }

    return new File([blob], replaceExtensionWithWebp(file.name), {
      type: 'image/webp',
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    decoded?.release();
  }
}
