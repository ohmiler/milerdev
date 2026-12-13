import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
    auth: vi.fn(),
    handlersGet: vi.fn(),
    handlersPost: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
    auth: mocks.auth,
    handlers: {
        GET: mocks.handlersGet,
        POST: mocks.handlersPost,
    },
}));

import { GET, POST } from '@/app/api/auth/[...nextauth]/route';
import { GET as sessionGET } from '@/app/api/auth/session/route';

describe('/api/auth/[...nextauth] route allowlist', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.auth.mockResolvedValue({ user: { id: 'u1', role: 'student' }, expires: '2026-12-31T00:00:00.000Z' });
        mocks.handlersGet.mockResolvedValue(new Response('ok-get', { status: 200 }));
        mocks.handlersPost.mockResolvedValue(new Response('ok-post', { status: 200 }));
    });

    it('serves GET /api/auth/session through auth() with private no-store headers', async () => {
        const res = await sessionGET(new NextRequest('http://localhost:3000/api/auth/session'));
        expect(res.status).toBe(200);
        expect(res.headers.get('cache-control')).toBe('private, no-store');
        expect(res.headers.get('vary')).toBe('Cookie');
        expect(mocks.handlersGet).not.toHaveBeenCalled();
    });

    it.each(['/api/auth/callback/google', '/api/auth/error'])(
        'delegates allowed GET %s to Better Auth',
        async (path) => {
            const res = await GET(new NextRequest(`http://localhost:3000${path}`));
            expect(res.status).toBe(200);
            expect(mocks.handlersGet).toHaveBeenCalledTimes(1);
        },
    );

    it.each([
        '/api/auth/credentials/signin',
        '/api/auth/sign-in/social',
        '/api/auth/sign-out',
        '/api/auth/callback/google',
    ])('delegates allowed POST %s to Better Auth', async (path) => {
        const res = await POST(new NextRequest(`http://localhost:3000${path}`, { method: 'POST' }));
        expect(res.status).toBe(200);
        expect(mocks.handlersPost).toHaveBeenCalledTimes(1);
    });

    it.each([
        '/api/auth/get-session',
        '/api/auth/list-sessions',
        '/api/auth/list-accounts',
        '/api/auth/account-info',
        '/api/auth/unknown',
    ])('blocks disallowed GET %s with 404 before reaching Better Auth', async (path) => {
        const res = await GET(new NextRequest(`http://localhost:3000${path}`));
        expect(res.status).toBe(404);
        expect(mocks.handlersGet).not.toHaveBeenCalled();
    });

    it.each([
        '/api/auth/update-user',
        '/api/auth/update-session',
        '/api/auth/get-access-token',
        '/api/auth/refresh-token',
        '/api/auth/link-social',
        '/api/auth/unlink-account',
        '/api/auth/revoke-session',
        '/api/auth/sign-up/email',
        '/api/auth/sign-in/email',
        '/api/auth/delete-user',
    ])('blocks disallowed POST %s with 404 before reaching Better Auth', async (path) => {
        const res = await POST(new NextRequest(`http://localhost:3000${path}`, { method: 'POST' }));
        expect(res.status).toBe(404);
        expect(mocks.handlersPost).not.toHaveBeenCalled();
    });
});
