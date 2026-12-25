'use client';

import { useState, type ReactNode } from 'react';
import Image, { type ImageProps } from 'next/image';

import type { CoverImage } from '@/lib/courses/cover-image';

type CourseCoverImageProps = Omit<ImageProps, 'src' | 'unoptimized' | 'onError'> & {
  /** Null when there is no cover to load; the fallback shows at once. */
  cover: CoverImage | null;
  /** Shown in place of the cover when there is none or it cannot be loaded. Give it the cover's size. */
  fallback: ReactNode;
};

/**
 * A course or bundle cover. Uploaded covers can be several megabytes, so covers on an allowed host
 * go through the image optimizer and arrive resized for the screen; any other cover is shown as is.
 */
export default function CourseCoverImage({ cover, alt, fallback, ...props }: CourseCoverImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!cover || cover.src === failedSrc) return fallback;
  return <Image {...props} alt={alt} src={cover.src} unoptimized={!cover.optimized} onError={() => setFailedSrc(cover.src)} />;
}
