import { NextResponse, type NextRequest } from 'next/server';
import { auth, handlers } from '@/lib/auth';
import { normalizeGoogleCallbackIssuer } from '@/lib/auth/google';

function normalizeGoogleIssuer(request: NextRequest): NextRequest {
    const url = new URL(request.url);

    if (!normalizeGoogleCallbackIssuer(url)) {
        return request;
    }

    const nextUrl = request.nextUrl.clone();
    nextUrl.searchParams.set('iss', url.searchParams.get('iss')!);

    return new Proxy(request, {
        get(target, prop, receiver) {
            if (prop === 'url') {
                return url.toString();
            }

            if (prop === 'nextUrl') {
                return nextUrl;
            }

            return Reflect.get(target, prop, receiver);
        },
    }) as NextRequest;
}

const ALLOWED_DELEGATED_GET_PATHS = new Set([
    '/api/auth/callback/google',
    '/api/auth/error',
]);

const ALLOWED_DELEGATED_POST_PATHS = new Set([
    '/api/auth/credentials/signin',
    '/api/auth/sign-in/social',
    '/api/auth/sign-out',
    '/api/auth/callback/google',
]);

function notFoundResponse() {
    return NextResponse.json(
        { error: 'Not found' },
        { status: 404 },
    );
}

export async function GET(request: NextRequest) {
    const pathname = request.nextUrl.pathname;

    if (pathname === '/api/auth/session') {
        const session = await auth(request.headers);
        return NextResponse.json(session, {
            headers: {
                'Cache-Control': 'private, no-store',
                Vary: 'Cookie',
            },
        });
    }

    if (!ALLOWED_DELEGATED_GET_PATHS.has(pathname)) {
        return notFoundResponse();
    }

    return handlers.GET(normalizeGoogleIssuer(request));
}

export async function POST(request: NextRequest) {
    if (!ALLOWED_DELEGATED_POST_PATHS.has(request.nextUrl.pathname)) {
        return notFoundResponse();
    }

    return handlers.POST(normalizeGoogleIssuer(request));
}
