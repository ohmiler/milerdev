import { beforeEach, describe, expect, it, vi } from 'vitest';
import { auth } from '@/lib/auth';

const mocks = vi.hoisted(() => ({
    uploadToBunny: vi.fn(),
    consumeAuthRateLimit: vi.fn(),
    logError: vi.fn(),
}));

vi.mock('@/lib/bunny/storage', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/bunny/storage')>();
    return {
        ...actual,
        uploadToBunny: mocks.uploadToBunny,
    };
});

vi.mock('@/lib/auth/rate-limit', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/auth/rate-limit')>();
    return {
        ...actual,
        consumeAuthRateLimit: mocks.consumeAuthRateLimit,
    };
});

vi.mock('@/lib/error-handler', () => ({
    logError: mocks.logError,
}));

import { POST } from '@/app/api/upload/route';

const mockedAuth = vi.mocked(auth) as unknown as { mockResolvedValue: (v: unknown) => void };

const VALID_SIGNATURES = {
    jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    png: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    gif87a: new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 0x01, 0x00]),
    gif89a: new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00]),
    webp: new Uint8Array([
        0x52, 0x49, 0x46, 0x46,
        0x24, 0x00, 0x00, 0x00,
        0x57, 0x45, 0x42, 0x50,
        0x56, 0x50, 0x38, 0x20,
    ]),
};

function makeUploadRequest(file?: File | string, folder?: string): Request {
    const formData = new FormData();
    if (file !== undefined) {
        formData.append('file', file);
    }
    if (folder !== undefined) {
        formData.append('folder', folder);
    }
    return new Request('http://localhost:3000/api/upload', {
        method: 'POST',
        body: formData,
    });
}

describe('POST /api/upload', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockedAuth.mockResolvedValue({ user: { id: 'admin-1', role: 'admin' } });
        mocks.consumeAuthRateLimit.mockResolvedValue({ success: true, remaining: 9, resetTime: Date.now() + 60_000 });
        mocks.uploadToBunny.mockResolvedValue({
            url: 'https://cdn.example.com/courses/cuid123.png',
            filePath: 'courses/cuid123.png',
            fileName: 'cuid123.png',
        });
    });

    it('returns 401 for unauthenticated requests', async () => {
        mockedAuth.mockResolvedValue(null);

        const res = await POST(makeUploadRequest(new File([VALID_SIGNATURES.png], 'a.png', { type: 'image/png' })));

        expect(res.status).toBe(401);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it.each(['student', 'instructor'])('returns 403 for non-admin role (%s)', async (role) => {
        mockedAuth.mockResolvedValue({ user: { id: 'user-1', role } });

        const res = await POST(makeUploadRequest(new File([VALID_SIGNATURES.png], 'a.png', { type: 'image/png' })));

        expect(res.status).toBe(403);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it('returns 429 when rate limit is exceeded', async () => {
        mocks.consumeAuthRateLimit.mockResolvedValue({ success: false, remaining: 0, resetTime: Date.now() + 30_000 });

        const res = await POST(makeUploadRequest(new File([VALID_SIGNATURES.png], 'a.png', { type: 'image/png' })));

        expect(res.status).toBe(429);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it('fails closed with 503 when durable rate limiter is unavailable', async () => {
        mocks.consumeAuthRateLimit.mockRejectedValue(new Error('Auth rate limiter unavailable'));

        const res = await POST(makeUploadRequest(new File([VALID_SIGNATURES.png], 'a.png', { type: 'image/png' })));

        expect(res.status).toBe(503);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it.each([
        ['image/jpeg', VALID_SIGNATURES.jpeg, 'photo.jpg', 'courses'],
        ['image/png', VALID_SIGNATURES.png, 'banner.png', 'bundles'],
        ['image/gif', VALID_SIGNATURES.gif87a, 'anim87.gif', 'courses'],
        ['image/gif', VALID_SIGNATURES.gif89a, 'anim89.gif', 'bundles'],
        ['image/webp', VALID_SIGNATURES.webp, 'thumb.webp', undefined],
    ])('accepts valid %s with matching magic bytes', async (mimeType, bytes, name, folder) => {
        const file = new File([bytes], name, { type: mimeType });
        const res = await POST(makeUploadRequest(file, folder));
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body).toEqual({
            success: true,
            url: 'https://cdn.example.com/courses/cuid123.png',
            fileName: 'cuid123.png',
        });
        expect(mocks.uploadToBunny).toHaveBeenCalledWith(expect.any(File), folder ?? 'courses');
    });

    it.each(['blog_covers', '../../etc', '../courses', 'avatars', 'media', 'courses/nested'])(
        'rejects non-allowlisted folder "%s" with 400',
        async (folder) => {
            const file = new File([VALID_SIGNATURES.png], 'ok.png', { type: 'image/png' });
            const res = await POST(makeUploadRequest(file, folder));

            expect(res.status).toBe(400);
            expect(mocks.uploadToBunny).not.toHaveBeenCalled();
        }
    );

    it('rejects missing file with 400', async () => {
        const res = await POST(makeUploadRequest());

        expect(res.status).toBe(400);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it('rejects non-File form field with 400', async () => {
        const res = await POST(makeUploadRequest('not-a-file'));

        expect(res.status).toBe(400);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it('rejects disallowed MIME type with 400', async () => {
        const htmlFile = new File(['<html><script>alert(1)</script></html>'], 'xss.html', { type: 'text/html' });
        const res = await POST(makeUploadRequest(htmlFile));

        expect(res.status).toBe(400);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it.each([
        ['HTML disguised as image/png', new TextEncoder().encode('<script>alert(1)</script>'), 'image/png', 'xss.png'],
        ['JPEG bytes declared as image/png', VALID_SIGNATURES.jpeg, 'image/png', 'mismatch.png'],
        ['PNG bytes declared as image/jpeg', VALID_SIGNATURES.png, 'image/jpeg', 'mismatch.jpg'],
        ['RIFF non-WEBP bytes declared as image/webp', new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]), 'image/webp', 'audio.webp'],
        ['empty file declared as image/jpeg', new Uint8Array([]), 'image/jpeg', 'empty.jpg'],
        ['truncated PNG header', new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'image/png', 'short.png'],
    ])('rejects spoofed/invalid content (%s) with 400', async (_label, bytes, declaredMime, filename) => {
        const file = new File([bytes], filename, { type: declaredMime });
        const res = await POST(makeUploadRequest(file));

        expect(res.status).toBe(400);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it('rejects files larger than 10MB with 400', async () => {
        const oversized = new Uint8Array(10 * 1024 * 1024 + 1);
        oversized.set(VALID_SIGNATURES.png, 0);
        const file = new File([oversized], 'huge.png', { type: 'image/png' });

        const res = await POST(makeUploadRequest(file));

        expect(res.status).toBe(400);
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it('rejects oversized Content-Length with 413 before buffering multipart formData', async () => {
        const req = new Request('http://localhost:3000/api/upload', {
            method: 'POST',
            headers: {
                'content-type': 'multipart/form-data; boundary=----boundary',
                'content-length': String(11 * 1024 * 1024 + 1),
            },
            body: '',
        });
        const formDataSpy = vi.spyOn(req, 'formData');

        const res = await POST(req);

        expect(res.status).toBe(413);
        expect(formDataSpy).not.toHaveBeenCalled();
        expect(mocks.uploadToBunny).not.toHaveBeenCalled();
    });

    it('logs structured error and returns 500 when uploadToBunny throws', async () => {
        mocks.uploadToBunny.mockRejectedValue(new Error('Bunny down'));
        const file = new File([VALID_SIGNATURES.png], 'ok.png', { type: 'image/png' });

        const res = await POST(makeUploadRequest(file));

        expect(res.status).toBe(500);
        expect(mocks.logError).toHaveBeenCalledWith(
            expect.any(Error),
            { action: 'upload.fetch_failed' }
        );
    });
});
