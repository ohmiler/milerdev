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

type AuthRouteHandler = (request: NextRequest) => Promise<Response>;

function notFoundResponse() {
    return NextResponse.json(
        { error: 'Not found' },
        { status: 404 },
    );
}

async function handleSessionGet(request: NextRequest): Promise<Response> {
    const session = await auth(request.headers);
    return NextResponse.json(session, {
        headers: {
            'Cache-Control': 'private, no-store',
            Vary: 'Cookie',
        },
    });
}

async function handleDelegatedGet(request: NextRequest): Promise<Response> {
    return handlers.GET(normalizeGoogleIssuer(request));
}

async function handleDelegatedPost(request: NextRequest): Promise<Response> {
    return handlers.POST(normalizeGoogleIssuer(request));
}

const GET_ROUTE_HANDLERS = new Map<string, AuthRouteHandler>([
    ['/api/auth/session', handleSessionGet],
    ['/api/auth/callback/google', handleDelegatedGet],
    ['/api/auth/error', handleDelegatedGet],
]);

const POST_ROUTE_HANDLERS = new Map<string, AuthRouteHandler>([
    ['/api/auth/credentials/signin', handleDelegatedPost],
    ['/api/auth/sign-in/social', handleDelegatedPost],
    ['/api/auth/sign-out', handleDelegatedPost],
    ['/api/auth/callback/google', handleDelegatedPost],
]);

export async function GET(request: NextRequest) {
    const handler = GET_ROUTE_HANDLERS.get(request.nextUrl.pathname);
    return handler ? handler(request) : notFoundResponse();
}

export async function POST(request: NextRequest) {
    const handler = POST_ROUTE_HANDLERS.get(request.nextUrl.pathname);
    return handler ? handler(request) : notFoundResponse();
}
