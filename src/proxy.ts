import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import {
    getClientThrottleKeyFromHeaders,
    isCloudflareWorkersRuntime,
} from '@/lib/security/client-ip';
import {
    DEFAULT_MAX_RATE_LIMIT_ENTRIES,
    DEFAULT_MAX_RATE_LIMIT_ENTRIES_PER_NAMESPACE,
    InMemoryRateLimitStore,
} from '@/lib/security/rate-limit';

type ProxyGlobal = typeof globalThis & {
    __milerdevProxyCleanupStarted?: boolean;
};

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const ADMIN_RATE_LIMIT = { maxRequests: 60, windowMs: RATE_LIMIT_WINDOW_MS } as const;
const LOGIN_RATE_LIMIT = { maxRequests: 10, windowMs: RATE_LIMIT_WINDOW_MS } as const;
const OG_IMAGE_RATE_LIMIT = { maxRequests: 20, windowMs: RATE_LIMIT_WINDOW_MS } as const;
const SERVER_ACTION_HEADER = 'next-action';
const GENERIC_AUTH_SIGNIN_PATH = '/api/auth/signin';
const API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const OG_IMAGE_PATHS = new Set(['/sale/opengraph-image', '/hostinger/opengraph-image']);
const MULTIPART_MAX_BYTES: Readonly<Record<string, number>> = {
    '/api/upload': 11 * 1024 * 1024,
    '/api/slip/verify': 6 * 1024 * 1024,
    '/api/bundles/slip/verify': 6 * 1024 * 1024,
};
const MULTIPART_API_PATHS = new Set(Object.keys(MULTIPART_MAX_BYTES));
const DELEGATED_NEXTAUTH_EXACT_PATHS = new Set([
    '/api/auth/signout',
    '/api/auth/sign-out',
    '/api/auth/session',
    '/api/auth/get-session',
    '/api/auth/csrf',
    '/api/auth/providers',
    '/api/auth/error',
    '/api/auth/verify-request',
    '/api/auth/credentials/signin',
]);
const DELEGATED_NEXTAUTH_PREFIXES = [
    '/api/auth/signin',
    '/api/auth/sign-in',
    '/api/auth/callback',
] as const;
const PRIVATE_API_PREFIXES = [
    '/api/admin',
    '/api/enrollments',
    '/api/enroll',
    '/api/progress',
    '/api/profile',
    '/api/payments',
    '/api/certificates',
    '/api/learning',
    '/api/promptpay',
] as const;

const proxyGlobal = globalThis as ProxyGlobal;
const baseSecurityHeaders: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

// Namespace-isolated in-memory rate limiter for optimistic proxy defense
const rateLimitStore = new InMemoryRateLimitStore(
    DEFAULT_MAX_RATE_LIMIT_ENTRIES,
    1_000,
    DEFAULT_MAX_RATE_LIMIT_ENTRIES_PER_NAMESPACE
);

// Cleanup stale entries every 5 minutes on long-lived Node runtimes.
// Cloudflare Workers disallow setInterval in module global scope; the store prunes lazily on check().
if (!proxyGlobal.__milerdevProxyCleanupStarted && !isCloudflareWorkersRuntime()) {
    const cleanupTimer = setInterval(() => {
        rateLimitStore.pruneExpired(Date.now());
    }, RATE_LIMIT_CLEANUP_INTERVAL_MS);
    cleanupTimer.unref?.();
    proxyGlobal.__milerdevProxyCleanupStarted = true;
}

function matchesPathPrefix(pathname: string, prefix: string): boolean {
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isOgImageRoute(pathname: string): boolean {
    return OG_IMAGE_PATHS.has(pathname);
}

function isDelegatedNextAuthRoute(pathname: string): boolean {
    if (DELEGATED_NEXTAUTH_EXACT_PATHS.has(pathname)) return true;
    return DELEGATED_NEXTAUTH_PREFIXES.some((prefix) => pathname.startsWith(`${prefix}/`));
}

function isCsrfProtectedApiRequest(request: NextRequest, pathname: string): boolean {
    if (!STATE_CHANGING_METHODS.has(request.method)) return false;
    if (!matchesPathPrefix(pathname, '/api')) return false;
    if (pathname === '/api/stripe/webhook') return false;
    if (isDelegatedNextAuthRoute(pathname)) return false;
    return true;
}

function isPrivateAuthenticatedApiRead(request: NextRequest, pathname: string): boolean {
    if (request.method !== 'GET' && request.method !== 'HEAD') return false;
    return PRIVATE_API_PREFIXES.some((prefix) => matchesPathPrefix(pathname, prefix));
}

function getForwardedProtocol(request: NextRequest): 'http:' | 'https:' | null {
    const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    if (proto === 'https') return 'https:';
    if (proto === 'http') return 'http:';
    return null;
}

function normalizeOrigin(raw: string | null | undefined): string | null {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return null;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
        if (!parsed.hostname) return null;
        return parsed.origin;
    } catch {
        return null;
    }
}

function getEffectiveHostname(request: NextRequest): string {
    const hostHeader = request.headers.get('host')?.trim();
    if (hostHeader && !/[\s/@\\]/.test(hostHeader)) {
        try {
            return new URL(`http://${hostHeader}`).hostname.toLowerCase();
        } catch {
            // Fall back to nextUrl hostname when Host header is malformed.
        }
    }
    return request.nextUrl.hostname.toLowerCase();
}

function shouldEmitUpgradeInsecureRequests(request: NextRequest, isProduction: boolean): boolean {
    if (!isProduction) return false;
    const forwardedProto = getForwardedProtocol(request);
    if (forwardedProto === 'https:' || request.nextUrl.protocol === 'https:') {
        return true;
    }
    return !LOOPBACK_HOSTS.has(getEffectiveHostname(request));
}

function isLoopbackOrigin(origin: string): boolean {
    try {
        return LOOPBACK_HOSTS.has(new URL(origin).hostname.toLowerCase());
    } catch {
        return false;
    }
}

function getAllowedOrigins(request: NextRequest): Set<string> {
    const allowed = new Set<string>();

    for (const candidate of [
        process.env.AUTH_URL,
        process.env.NEXTAUTH_URL,
        process.env.NEXT_PUBLIC_APP_URL,
    ]) {
        const normalized = normalizeOrigin(candidate);
        if (normalized) {
            allowed.add(normalized);
        }
    }

    const effectiveProtocol = getForwardedProtocol(request) ?? request.nextUrl.protocol;
    const hostHeader = request.headers.get('host')?.trim();
    const requestOrigin = (hostHeader && !/[\s/@\\]/.test(hostHeader)
        ? normalizeOrigin(`${effectiveProtocol}//${hostHeader}`)
        : normalizeOrigin(`${effectiveProtocol}//${request.nextUrl.host}`))
        ?? normalizeOrigin(request.nextUrl.origin);

    // In production, trust configured canonical origins rather than spoofable Host/X-Forwarded-Proto
    // headers, except for loopback test/preview runs or when no canonical origin env is set.
    const isProduction = process.env.NODE_ENV === 'production';
    if (requestOrigin && (!isProduction || allowed.size === 0 || isLoopbackOrigin(requestOrigin))) {
        allowed.add(requestOrigin);
    }

    return allowed;
}

function getContentTypeMediaType(request: NextRequest): string | null {
    const raw = request.headers.get('content-type');
    if (!raw) return null;
    const mediaType = raw.split(';', 1)[0]?.trim().toLowerCase();
    return mediaType || null;
}

function isBodylessRequest(request: NextRequest): boolean {
    if (request.headers.has('transfer-encoding')) return false;
    const contentLength = request.headers.get('content-length')?.trim();
    return !contentLength || contentLength === '0';
}

function parsePositiveContentLength(request: NextRequest): number | null {
    if (request.headers.has('transfer-encoding')) return null;
    const raw = request.headers.get('content-length')?.trim();
    if (!raw || !/^\d+$/.test(raw)) return null;
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function buildDocumentContentSecurityPolicy(
    isProduction: boolean,
    includeUpgradeInsecureRequests: boolean
): string {
    const scriptSrc = isProduction
        ? "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com"
        : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://static.cloudflareinsights.com";
    const imgSrc = isProduction
        ? "img-src 'self' data: blob: https:"
        : "img-src 'self' data: blob: https: http:";

    return [
        "default-src 'self'",
        scriptSrc,
        "style-src 'self' 'unsafe-inline'",
        imgSrc,
        "font-src 'self'",
        "connect-src 'self' https://challenges.cloudflare.com https://cloudflareinsights.com",
        "frame-src 'self' https://challenges.cloudflare.com https://iframe.mediadelivery.net https://video.bunnycdn.com https://www.youtube-nocookie.com https://player.vimeo.com",
        "frame-ancestors 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        ...(includeUpgradeInsecureRequests ? ['upgrade-insecure-requests'] : []),
    ].join('; ');
}

function isDocumentRequest(request: NextRequest, pathname: string): boolean {
    if (matchesPathPrefix(pathname, '/api')) return false;
    if (isOgImageRoute(pathname)) return false;
    const accept = request.headers.get('accept');
    return request.method === 'GET' && !!accept && accept.includes('text/html');
}

function appendVaryHeader(headers: Headers, token: string): void {
    const existing = headers.get('Vary');
    if (!existing) {
        headers.set('Vary', token);
        return;
    }
    const tokens = existing
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
    if (!tokens.some((part) => part.toLowerCase() === token.toLowerCase())) {
        headers.set('Vary', [...tokens, token].join(', '));
    }
}

function applySecurityHeaders(
    request: NextRequest,
    pathname: string,
    response: NextResponse
): NextResponse {
    const isProduction = process.env.NODE_ENV === 'production';

    Object.entries(baseSecurityHeaders).forEach(([key, value]) => {
        response.headers.set(key, value);
    });

    if (isDocumentRequest(request, pathname)) {
        response.headers.set(
            'Content-Security-Policy',
            buildDocumentContentSecurityPolicy(
                isProduction,
                shouldEmitUpgradeInsecureRequests(request, isProduction)
            )
        );
    } else {
        response.headers.set('Content-Security-Policy', API_CONTENT_SECURITY_POLICY);
    }

    if (isProduction) {
        response.headers.set(
            'Strict-Transport-Security',
            'max-age=31536000; includeSubDomains; preload'
        );
    }

    return response;
}

function createRateLimitResponse(
    request: NextRequest,
    pathname: string,
    message: string
): NextResponse {
    const response = NextResponse.json(
        { error: message },
        { status: 429 }
    );

    response.headers.set('Retry-After', String(RATE_LIMIT_WINDOW_MS / 1000));

    return applySecurityHeaders(request, pathname, response);
}

function createCsrfForbiddenResponse(request: NextRequest, pathname: string): NextResponse {
    const response = NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
    );
    return applySecurityHeaders(request, pathname, response);
}

function createUnsupportedMediaTypeResponse(request: NextRequest, pathname: string): NextResponse {
    const response = NextResponse.json(
        { error: 'Unsupported Media Type' },
        { status: 415 }
    );
    return applySecurityHeaders(request, pathname, response);
}

function createPayloadTooLargeResponse(request: NextRequest, pathname: string): NextResponse {
    const response = NextResponse.json(
        { error: 'Payload Too Large' },
        { status: 413 }
    );
    return applySecurityHeaders(request, pathname, response);
}

function validateApiCsrf(request: NextRequest, pathname: string): NextResponse | null {
    const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
    if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
        return createCsrfForbiddenResponse(request, pathname);
    }

    if (request.headers.has('origin')) {
        const origin = normalizeOrigin(request.headers.get('origin'));
        const allowedOrigins = getAllowedOrigins(request);
        if (!origin || !allowedOrigins.has(origin)) {
            return createCsrfForbiddenResponse(request, pathname);
        }
    }

    const mediaType = getContentTypeMediaType(request);
    if (MULTIPART_API_PATHS.has(pathname)) {
        if (mediaType !== 'multipart/form-data') {
            return createUnsupportedMediaTypeResponse(request, pathname);
        }
        const contentLength = parsePositiveContentLength(request);
        const maxBytes = MULTIPART_MAX_BYTES[pathname];
        if (contentLength === null || contentLength > maxBytes) {
            return createPayloadTooLargeResponse(request, pathname);
        }
        return null;
    }

    if (mediaType === 'application/json') {
        return null;
    }

    if (request.method === 'DELETE' && !mediaType && isBodylessRequest(request)) {
        return null;
    }

    return createUnsupportedMediaTypeResponse(request, pathname);
}

function isUnsupportedServerActionRequest(request: NextRequest): boolean {
    if (request.method !== 'POST') return false;

    // MilerDev does not define Server Actions. Mutations go through route
    // handlers/client fetch, so any next-action POST is either a scanner probe or
    // a stale browser tab from another deployment.
    return request.headers.has(SERVER_ACTION_HEADER);
}

function createInvalidServerActionResponse(request: NextRequest, pathname: string): NextResponse {
    const response = new NextResponse('Server action not found.', {
        status: 404,
        headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'X-MilerDev-Blocked': 'invalid-server-action',
        },
    });

    return applySecurityHeaders(request, pathname, response);
}

function isUnsupportedAuthSigninPost(request: NextRequest, pathname: string): boolean {
    return request.method === 'POST' && pathname === GENERIC_AUTH_SIGNIN_PATH;
}

function createInvalidAuthSigninResponse(request: NextRequest, pathname: string): NextResponse {
    const response = new NextResponse('Invalid auth request.', {
        status: 400,
        headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'X-MilerDev-Blocked': 'invalid-auth-signin',
        },
    });

    return applySecurityHeaders(request, pathname, response);
}

export function proxy(request: NextRequest) {
    const pathname = request.nextUrl.pathname;
    const isAdminApiRoute = matchesPathPrefix(pathname, '/api/admin');
    const isCredentialsCallbackRoute =
        pathname === '/api/auth/credentials/signin'
        || pathname === '/api/auth/callback/credentials';

    if (isUnsupportedServerActionRequest(request)) {
        return createInvalidServerActionResponse(request, pathname);
    }

    if (isUnsupportedAuthSigninPost(request, pathname)) {
        return createInvalidAuthSigninResponse(request, pathname);
    }

    // Rate limit admin API: 60 requests per minute per IP (per /64 for IPv6)
    if (isAdminApiRoute) {
        const ip = getClientThrottleKeyFromHeaders(request.headers);
        if (!rateLimitStore.check(`admin:${ip}`, ADMIN_RATE_LIMIT).success) {
            return createRateLimitResponse(request, pathname, 'Too many requests. Please try again later.');
        }
    }

    // Rate limit auth login: 10 requests per minute per IP (per /64 for IPv6)
    if (isCredentialsCallbackRoute) {
        const ip = getClientThrottleKeyFromHeaders(request.headers);
        if (!rateLimitStore.check(`login:${ip}`, LOGIN_RATE_LIMIT).success) {
            return createRateLimitResponse(request, pathname, 'Too many login attempts. Please try again later.');
        }
    }

    // Rate limit dynamic OpenGraph image rasterization: 20 requests per minute per IP
    if (isOgImageRoute(pathname)) {
        const ip = getClientThrottleKeyFromHeaders(request.headers);
        if (!rateLimitStore.check(`og:${ip}`, OG_IMAGE_RATE_LIMIT).success) {
            return createRateLimitResponse(request, pathname, 'Too many requests. Please try again later.');
        }
    }

    if (isCsrfProtectedApiRequest(request, pathname)) {
        const csrfRejection = validateApiCsrf(request, pathname);
        if (csrfRejection) {
            return csrfRejection;
        }
    }

    const response = NextResponse.next();

    if (isPrivateAuthenticatedApiRead(request, pathname)) {
        if (!response.headers.has('Cache-Control')) {
            response.headers.set('Cache-Control', 'private, no-store');
        }
        appendVaryHeader(response.headers, 'Cookie');
    }

    return applySecurityHeaders(request, pathname, response);
}

// Configure which paths the proxy runs on:
// - Always match /api/:path* (never bypassed by image/static suffixes)
// - Exclude only Next.js internals and exact real static files/folders in public/ and src/app/
export const config = {
    matcher: [
        '/api/:path*',
        '/((?!api(?:/|$)|_next/static(?:/|$)|_next/image(?:/|$)|favicon\\.ico$|icon\\.png$|robots\\.txt$|sitemap\\.xml$|og-image\\.png$|milerdev-logo-transparent\\.png$|images/|partners/|showcase/|sponsors/).*)',
    ],
};
