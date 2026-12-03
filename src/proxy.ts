import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getClientThrottleKeyFromHeaders } from '@/lib/security/client-ip';

type ProxyGlobal = typeof globalThis & {
    __milerdevProxyCleanupStarted?: boolean;
};

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ENTRIES = 10_000;
const SERVER_ACTION_HEADER = 'next-action';
const GENERIC_AUTH_SIGNIN_PATH = '/api/auth/signin';
const proxyGlobal = globalThis as ProxyGlobal;
const baseSecurityHeaders: Record<string, string> = {
    'X-XSS-Protection': '1; mode=block',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
};
const staticDocumentSecurityHeaders: Record<string, string> = {
    'X-Frame-Options': 'SAMEORIGIN',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function buildContentSecurityPolicy(isProduction: boolean): string {
    const scriptSrc = isProduction
        ? "script-src 'self' 'unsafe-inline' https://js.stripe.com https://player.bunnycdn.com"
        : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://player.bunnycdn.com";
    const imgSrc = isProduction
        ? "img-src 'self' data: blob: https:"
        : "img-src 'self' data: blob: https: http:";

    return [
        "default-src 'self'",
        scriptSrc,
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        imgSrc,
        "font-src 'self' https://fonts.gstatic.com",
        "connect-src 'self' https://api.stripe.com https://*.bunny.net https://*.bunnyinfra.net",
        "frame-src 'self' https://js.stripe.com https://*.bunny.net https://iframe.mediadelivery.net https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
        "frame-ancestors 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
    ].join('; ');
}

// Simple in-memory rate limiter for proxy
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

function pruneExpiredRateLimits(now: number): void {
    for (const [key, entry] of rateLimitStore.entries()) {
        if (entry.resetTime < now) rateLimitStore.delete(key);
    }
}

function middlewareRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const entry = rateLimitStore.get(key);
    if (!entry || entry.resetTime < now) {
        if (entry) {
            rateLimitStore.delete(key);
        }
        if (rateLimitStore.size >= RATE_LIMIT_MAX_ENTRIES) {
            pruneExpiredRateLimits(now);
            if (rateLimitStore.size >= RATE_LIMIT_MAX_ENTRIES) {
                const oldestKey = rateLimitStore.keys().next().value;
                if (oldestKey !== undefined) {
                    rateLimitStore.delete(oldestKey);
                }
            }
        }
        rateLimitStore.set(key, { count: 1, resetTime: now + windowMs });
        return true;
    }
    entry.count++;
    return entry.count <= maxRequests;
}

// Cleanup stale entries every 5 minutes
if (!proxyGlobal.__milerdevProxyCleanupStarted) {
    const cleanupTimer = setInterval(() => {
        pruneExpiredRateLimits(Date.now());
    }, RATE_LIMIT_CLEANUP_INTERVAL_MS);
    cleanupTimer.unref?.();
    proxyGlobal.__milerdevProxyCleanupStarted = true;
}

function isDocumentRequest(request: NextRequest): boolean {
    const accept = request.headers.get('accept');
    return request.method === 'GET' && !!accept && accept.includes('text/html');
}

function applySecurityHeaders(request: NextRequest, response: NextResponse): NextResponse {
    const isProduction = process.env.NODE_ENV === 'production';

    Object.entries(baseSecurityHeaders).forEach(([key, value]) => {
        response.headers.set(key, value);
    });

    if (isDocumentRequest(request)) {
        Object.entries(staticDocumentSecurityHeaders).forEach(([key, value]) => {
            response.headers.set(key, value);
        });
        response.headers.set('Content-Security-Policy', buildContentSecurityPolicy(isProduction));
    }

    if (isProduction) {
        response.headers.set(
            'Strict-Transport-Security',
            'max-age=31536000; includeSubDomains; preload'
        );
    }

    return response;
}

function createRateLimitResponse(request: NextRequest, message: string): NextResponse {
    const response = NextResponse.json(
        { error: message },
        { status: 429 }
    );

    response.headers.set('Retry-After', String(RATE_LIMIT_WINDOW_MS / 1000));

    return applySecurityHeaders(request, response);
}

function isUnsupportedServerActionRequest(request: NextRequest): boolean {
    if (request.method !== 'POST') return false;

    // MilerDev does not define Server Actions. Mutations go through route
    // handlers/client fetch, so any next-action POST is either a scanner probe or
    // a stale browser tab from another deployment.
    return request.headers.has(SERVER_ACTION_HEADER);
}

function createInvalidServerActionResponse(request: NextRequest): NextResponse {
    const response = new NextResponse('Server action not found.', {
        status: 404,
        headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'X-MilerDev-Blocked': 'invalid-server-action',
        },
    });

    return applySecurityHeaders(request, response);
}

function isUnsupportedAuthSigninPost(request: NextRequest, pathname: string): boolean {
    return request.method === 'POST' && pathname === GENERIC_AUTH_SIGNIN_PATH;
}

function createInvalidAuthSigninResponse(request: NextRequest): NextResponse {
    const response = new NextResponse('Invalid auth request.', {
        status: 400,
        headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'X-MilerDev-Blocked': 'invalid-auth-signin',
        },
    });

    return applySecurityHeaders(request, response);
}

export function proxy(request: NextRequest) {
    const pathname = request.nextUrl.pathname;
    const isAdminApiRoute = pathname.startsWith('/api/admin');
    const isCredentialsCallbackRoute = pathname === '/api/auth/callback/credentials';

    if (isUnsupportedServerActionRequest(request)) {
        return createInvalidServerActionResponse(request);
    }

    if (isUnsupportedAuthSigninPost(request, pathname)) {
        return createInvalidAuthSigninResponse(request);
    }

    // Rate limit admin API: 60 requests per minute per IP (per /64 for IPv6)
    if (isAdminApiRoute) {
        const ip = getClientThrottleKeyFromHeaders(request.headers);
        if (!middlewareRateLimit(`admin:${ip}`, 60, RATE_LIMIT_WINDOW_MS)) {
            return createRateLimitResponse(request, 'Too many requests. Please try again later.');
        }
    }

    // Rate limit auth login: 10 requests per minute per IP (per /64 for IPv6)
    if (isCredentialsCallbackRoute) {
        const ip = getClientThrottleKeyFromHeaders(request.headers);
        if (!middlewareRateLimit(`login:${ip}`, 10, RATE_LIMIT_WINDOW_MS)) {
            return createRateLimitResponse(request, 'Too many login attempts. Please try again later.');
        }
    }

    const response = NextResponse.next();

    return applySecurityHeaders(request, response);
}

// Configure which paths the proxy runs on
export const config = {
    matcher: [
        // Skip internal paths and static files
        '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    ],
};
