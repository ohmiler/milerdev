import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    logError: vi.fn(),
    logEvent: vi.fn(),
}));

vi.mock('@/lib/error-handler', () => ({
    logError: mocks.logError,
    logEvent: mocks.logEvent,
}));

import { deleteFromBunny, uploadToBunny } from '@/lib/bunny/storage';

const ENV_KEYS = [
    'BUNNY_STORAGE_API_KEY',
    'BUNNY_STORAGE_ZONE',
    'BUNNY_STORAGE_REGION',
    'BUNNY_CDN_URL',
] as const;

describe('bunny storage', () => {
    const originalEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        for (const key of ENV_KEYS) {
            originalEnv[key] = process.env[key];
        }
        process.env.BUNNY_STORAGE_API_KEY = 'test-storage-key';
        process.env.BUNNY_STORAGE_ZONE = 'test-zone';
        process.env.BUNNY_STORAGE_REGION = 'sg';
        process.env.BUNNY_CDN_URL = 'https://cdn.example.com';

        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        for (const key of ENV_KEYS) {
            if (originalEnv[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = originalEnv[key];
            }
        }
    });

    describe('uploadToBunny', () => {
        it.each([
            ['image/jpeg', 'jpg', 'evil.html'],
            ['image/png', 'png', '../../payload.php'],
            ['image/webp', 'webp', 'no-extension'],
            ['image/gif', 'gif', 'script.svg.exe'],
        ])('derives .%s strictly from MIME type %s and ignores file.name %s', async (mimeType, expectedExt, untrustedName) => {
            fetchMock.mockResolvedValue(new Response(null, { status: 201 }));

            const file = new File([new Uint8Array([1, 2, 3, 4])], untrustedName, { type: mimeType });
            const result = await uploadToBunny(file, 'courses');

            expect(result.fileName).toMatch(new RegExp(`^[a-z0-9]+\\.${expectedExt}$`));
            expect(result.filePath).toBe(`courses/${result.fileName}`);
            expect(result.url).toBe(`https://cdn.example.com/courses/${result.fileName}`);
            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(fetchMock).toHaveBeenCalledWith(
                `https://sg.storage.bunnycdn.com/test-zone/courses/${result.fileName}`,
                expect.objectContaining({
                    method: 'PUT',
                    headers: expect.objectContaining({
                        AccessKey: 'test-storage-key',
                        'Content-Type': 'application/octet-stream',
                    }),
                    signal: expect.any(AbortSignal),
                })
            );
        });

        it.each(['text/html', 'image/svg+xml', 'application/javascript', ''])(
            'rejects unsupported MIME type "%s" without calling Bunny',
            async (mimeType) => {
                const file = new File([new Uint8Array([1, 2, 3])], 'fake.jpg', { type: mimeType });

                await expect(uploadToBunny(file, 'courses')).rejects.toThrow('Unsupported file type');
                expect(fetchMock).not.toHaveBeenCalled();
            }
        );

        it('accepts allowlisted folders ("courses", "bundles") and defaults to "courses"', async () => {
            fetchMock.mockResolvedValue(new Response(null, { status: 201 }));

            const file = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' });
            const defaultUpload = await uploadToBunny(file);
            expect(defaultUpload.filePath).toMatch(/^courses\/[a-z0-9]+\.png$/);

            const bundleUpload = await uploadToBunny(file, 'bundles');
            expect(bundleUpload.filePath).toMatch(/^bundles\/[a-z0-9]+\.png$/);
        });

        it.each(['../../etc', '../..///', 'media', 'blog_covers', 'avatars', ''])(
            'rejects non-allowlisted folder "%s" without calling Bunny',
            async (badFolder) => {
                const file = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' });

                await expect(uploadToBunny(file, badFolder)).rejects.toThrow('Unsupported upload folder');
                expect(fetchMock).not.toHaveBeenCalled();
            }
        );

        it('throws and logs event when Bunny Storage returns non-OK', async () => {
            fetchMock.mockResolvedValue(new Response(null, { status: 502 }));

            const file = new File([new Uint8Array([1, 2, 3])], 'photo.jpg', { type: 'image/jpeg' });
            await expect(uploadToBunny(file, 'courses')).rejects.toThrow('Failed to upload to Bunny Storage');
            expect(mocks.logEvent).toHaveBeenCalledWith('bunny.upload.failed.502', 'warn');
        });
    });

    describe('deleteFromBunny', () => {
        it('deletes a valid storage path', async () => {
            fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

            const deleted = await deleteFromBunny('courses/abc123_def-456.webp');

            expect(deleted).toBe(true);
            expect(fetchMock).toHaveBeenCalledWith(
                'https://sg.storage.bunnycdn.com/test-zone/courses/abc123_def-456.webp',
                expect.objectContaining({
                    method: 'DELETE',
                    headers: { AccessKey: 'test-storage-key' },
                    signal: expect.any(AbortSignal),
                })
            );
        });

        it('deletes a valid full CDN URL', async () => {
            fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

            const deleted = await deleteFromBunny('https://cdn.example.com/courses/abc123.jpg');

            expect(deleted).toBe(true);
            expect(fetchMock).toHaveBeenCalledWith(
                'https://sg.storage.bunnycdn.com/test-zone/courses/abc123.jpg',
                expect.objectContaining({ method: 'DELETE' })
            );
        });

        it.each([
            '../secret.jpg',
            'courses/../secret.jpg',
            'courses/../../etc/passwd',
            'courses/a..b.jpg',
            'courses\\abc.jpg',
            '/courses/abc.jpg',
            'https://cdn.example.com//courses/abc.jpg',
            'https://cdn.example.com/../secret.jpg',
            'https://evil.example.com/courses/abc.jpg',
            'courses/abc.jpg\0.png',
            'courses/abc%2e%2e.jpg',
            'courses/abc.jpg?delete=all',
            'courses/abc.jpg#frag',
            'courses/file name.jpg',
            'courses/',
            '',
        ])('rejects unsafe path "%s" without calling Bunny', async (unsafeInput) => {
            const deleted = await deleteFromBunny(unsafeInput);

            expect(deleted).toBe(false);
            expect(fetchMock).not.toHaveBeenCalled();
            expect(mocks.logEvent).toHaveBeenCalledWith('bunny.delete.invalid_path', 'warn');
        });

        it('returns false and logs event when Bunny returns non-OK', async () => {
            fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

            const deleted = await deleteFromBunny('courses/missing.jpg');

            expect(deleted).toBe(false);
            expect(mocks.logEvent).toHaveBeenCalledWith('bunny.delete.failed.404', 'warn');
        });

        it('returns false and logs error when fetch throws', async () => {
            fetchMock.mockRejectedValue(new Error('network down'));

            const deleted = await deleteFromBunny('courses/abc.jpg');

            expect(deleted).toBe(false);
            expect(mocks.logError).toHaveBeenCalledWith(
                expect.any(Error),
                { action: 'bunny.delete.failed' }
            );
        });
    });
});
