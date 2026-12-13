import { NextResponse, type NextRequest } from 'next/server';
import { handlers } from '@/lib/auth';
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

function notFoundResponse() {
    return NextResponse.json(
        { error: 'Not found' },
        { status: 404 },
    );
}

export async function GET(request: NextRequest) {
    switch (request.nextUrl.pathname) {
        case '/api/auth/callback/google':
        case '/api/auth/error':
            return handlers.GET(normalizeGoogleIssuer(request));
        default:
            return notFoundResponse();
    }
}

export async function POST(request: NextRequest) {
    switch (request.nextUrl.pathname) {
        case '/api/auth/credentials/signin':
        case '/api/auth/sign-in/social':
        case '/api/auth/sign-out':
        case '/api/auth/callback/google':
            return handlers.POST(normalizeGoogleIssuer(request));
        default:
            return notFoundResponse();
    }
}
