import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';

describe('Next.js production cache and image configuration', () => {
    it('disables the default in-memory server cache', () => {
        expect(nextConfig.cacheMaxMemorySize).toBe(0);
    });

    it('serves modern AVIF and WebP formats through the image optimizer', () => {
        expect(nextConfig.images?.formats).toEqual(['image/avif', 'image/webp']);
    });
});
