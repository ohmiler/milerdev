import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

function makeRequest(
    pathname: string,
    init?: ConstructorParameters<typeof NextRequest>[1],
    baseUrl = 'http://localhost:3000'
): NextRequest {
    return new NextRequest(new URL(pathname, baseUrl), init);
}

async function loadProxy() {
    vi.resetModules();
    return import('@/proxy');
}

function matchesProxyConfig(matchers: readonly string[], pathname: string): boolean {
    return matchers.some((pattern) => {
        if (pattern === '/api/:path*') {
            return pathname === '/api' || pathname.startsWith('/api/');
        }
        return new RegExp(`^${pattern}$`).test(pathname);
    });
}

function parseCspDirectives(csp: string): Record<string, string[]> {
    return Object.fromEntries(
        csp.split('; ').map((directive) => {
            const [name, ...sources] = directive.split(/\s+/);
            return [name, sources];
        })
    );
}

describe('proxy', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.useRealTimers();
    });

    describe('config.matcher', () => {
        it('always matches /api paths (even with image suffixes), unknown .png paths, and OG image routes', async () => {
            const { config } = await loadProxy();

            for (const path of [
                '/',
                '/courses',
                '/api',
                '/api/health',
                '/api/admin/users',
                '/api/admin/users/x.png',
                '/api/admin/reports/export.svg',
                '/nonexistent.png',
                '/x.png',
                '/sale/opengraph-image',
                '/hostinger/opengraph-image',
                '/favicon.ico/bypass',
            ]) {
                expect(matchesProxyConfig(config.matcher, path), `expected proxy matcher to include ${path}`).toBe(true);
            }
        });

        it('skips only Next.js internals and real static public/app assets', async () => {
            const { config } = await loadProxy();

            for (const path of [
                '/_next/static/chunks/main.js',
                '/_next/image',
                '/favicon.ico',
                '/icon.png',
                '/robots.txt',
                '/sitemap.xml',
                '/og-image.png',
                '/milerdev-logo-transparent.png',
                '/images/hero.png',
                '/partners/partner-logo.svg',
                '/showcase/demo.webp',
                '/sponsors/hostinger/share-background.jpg',
            ]) {
                expect(matchesProxyConfig(config.matcher, path), `expected proxy matcher to skip ${path}`).toBe(false);
            }
        });
    });

    describe('probe and legacy auth guards', () => {
        it('returns 404 before Next logs malformed Server Action probes (including .png paths)', async () => {
            const { proxy } = await loadProxy();

            for (const pathname of ['/login', '/x.png']) {
                const response = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            'content-type': 'text/plain',
                            'next-action': 'x',
                        },
                    })
                );

                expect(response.status).toBe(404);
                expect(response.headers.get('content-type')).toContain('text/plain');
                expect(response.headers.get('x-milerdev-blocked')).toBe('invalid-server-action');
                expect(response.headers.get('x-frame-options')).toBe('DENY');
                expect(response.headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
                expect(response.headers.get('x-xss-protection')).toBeNull();
                expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'");
                expect(await response.text()).toBe('Server action not found.');
            }
        });

        it('returns 404 before Next logs stale Server Action IDs from old deployments', async () => {
            const { proxy } = await loadProxy();

            const response = proxy(
                makeRequest('/login', {
                    method: 'POST',
                    headers: {
                        'content-type': 'text/plain',
                        'next-action': '311d876f8faf60d027a0bbd7cda38dfb758ba950',
                    },
                })
            );

            expect(response.status).toBe(404);
            expect(response.headers.get('x-milerdev-blocked')).toBe('invalid-server-action');
            expect(await response.text()).toBe('Server action not found.');
        });

        it('blocks generic auth sign-in POSTs before Auth.js logs MissingCSRF', async () => {
            const { proxy } = await loadProxy();

            const response = proxy(
                makeRequest('/api/auth/signin', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/x-www-form-urlencoded',
                    },
                })
            );

            expect(response.status).toBe(400);
            expect(response.headers.get('x-milerdev-blocked')).toBe('invalid-auth-signin');
            expect(await response.text()).toBe('Invalid auth request.');
        });

        it('continues provider-specific auth sign-in and NextAuth delegated POSTs', async () => {
            const { proxy } = await loadProxy();

            for (const pathname of ['/api/auth/signin/google', '/api/auth/signout', '/api/auth/callback/google']) {
                const response = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            'content-type': 'application/x-www-form-urlencoded',
                        },
                    })
                );

                expect(response.status).toBe(200);
                expect(response.headers.get('x-milerdev-blocked')).toBeNull();
            }
        });

        it('continues normal credentials callback POST requests without a Server Action header', async () => {
            const { proxy } = await loadProxy();

            const response = proxy(
                makeRequest('/api/auth/callback/credentials', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        'x-forwarded-for': '203.0.113.24',
                    },
                })
            );

            expect(response.status).toBe(200);
            expect(response.headers.get('x-milerdev-blocked')).toBeNull();
        });
    });

    describe('security headers and CSP', () => {
        it('sets hardened document CSP with upgrade-insecure-requests and removes X-XSS-Protection in production', async () => {
            vi.stubEnv('NODE_ENV', 'production');
            const { proxy } = await loadProxy();

            const response = proxy(
                makeRequest(
                    '/courses',
                    {
                        method: 'GET',
                        headers: {
                            accept: 'text/html,application/xhtml+xml',
                            'x-forwarded-proto': 'https',
                            host: 'milerdev.com',
                        },
                    },
                    'https://milerdev.com'
                )
            );

            expect(response.headers.get('x-xss-protection')).toBeNull();
            expect(response.headers.get('x-content-type-options')).toBe('nosniff');
            expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
            expect(response.headers.get('x-frame-options')).toBe('DENY');
            expect(response.headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');

            const csp = response.headers.get('content-security-policy');
            expect(csp).toBeTruthy();

            const directives = parseCspDirectives(csp!);

            expect(directives['script-src']).toEqual([
                "'self'",
                "'unsafe-inline'",
                'https://challenges.cloudflare.com',
                'https://static.cloudflareinsights.com',
            ]);
            expect(directives['script-src']).not.toContain("'unsafe-eval'");
            expect(directives['style-src']).toEqual(["'self'", "'unsafe-inline'"]);
            expect(directives['font-src']).toEqual(["'self'"]);

            expect(directives['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https:']);
            expect(directives['img-src']).not.toContain('http:');

            expect(directives['connect-src']).toEqual([
                "'self'",
                'https://challenges.cloudflare.com',
                'https://cloudflareinsights.com',
            ]);
            expect(directives['frame-src']).toEqual([
                "'self'",
                'https://challenges.cloudflare.com',
                'https://iframe.mediadelivery.net',
                'https://video.bunnycdn.com',
                'https://www.youtube-nocookie.com',
                'https://player.vimeo.com',
            ]);
            expect(directives['frame-ancestors']).toEqual(["'none'"]);
            expect(directives['upgrade-insecure-requests']).toEqual([]);

            expect(response.headers.get('strict-transport-security')).toBe(
                'max-age=31536000; includeSubDomains; preload'
            );
        });

        it('omits upgrade-insecure-requests on loopback HTTP production runs (Required E2E compatibility)', async () => {
            vi.stubEnv('NODE_ENV', 'production');
            const { proxy } = await loadProxy();

            const response = proxy(
                makeRequest(
                    '/courses',
                    {
                        method: 'GET',
                        headers: {
                            accept: 'text/html,application/xhtml+xml',
                        },
                    },
                    'http://127.0.0.1:3100'
                )
            );

            const directives = parseCspDirectives(response.headers.get('content-security-policy')!);
            expect(directives['upgrade-insecure-requests']).toBeUndefined();
            expect(directives['script-src']).not.toContain("'unsafe-eval'");
            expect(directives['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https:']);
        });

        it('allows unsafe-eval and http: img-src in non-production CSP for local development', async () => {
            vi.stubEnv('NODE_ENV', 'development');
            const { proxy } = await loadProxy();

            const response = proxy(
                makeRequest('/courses', {
                    method: 'GET',
                    headers: {
                        accept: 'text/html,application/xhtml+xml',
                    },
                })
            );

            const csp = response.headers.get('content-security-policy');
            expect(csp).toBeTruthy();

            const directives = parseCspDirectives(csp!);

            expect(directives['script-src']).toContain("'unsafe-eval'");
            expect(directives['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https:', 'http:']);
            expect(directives['upgrade-insecure-requests']).toBeUndefined();
            expect(response.headers.get('strict-transport-security')).toBeNull();
            expect(response.headers.get('x-xss-protection')).toBeNull();
        });

        it('emits strict API CSP and full security headers on API and non-HTML responses (even with Accept: text/html)', async () => {
            vi.stubEnv('NODE_ENV', 'production');
            const { proxy } = await loadProxy();

            for (const [pathname, accept] of [
                ['/api/health', 'application/json'],
                ['/api/admin/users/export', 'text/html,application/xhtml+xml'],
                ['/sale/opengraph-image', 'image/png'],
                ['/sale/opengraph-image', 'text/html'],
            ] as const) {
                const response = proxy(
                    makeRequest(pathname, {
                        method: 'GET',
                        headers: { accept },
                    })
                );

                expect(response.headers.get('content-security-policy')).toBe(
                    "default-src 'none'; frame-ancestors 'none'"
                );
                expect(response.headers.get('x-content-type-options')).toBe('nosniff');
                expect(response.headers.get('x-frame-options')).toBe('DENY');
                expect(response.headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
                expect(response.headers.get('x-xss-protection')).toBeNull();
            }
        });
    });

    describe('OG image rate limiting', () => {
        it('rate limits /sale/opengraph-image and /hostinger/opengraph-image at 20 req/min per IP', async () => {
            const { proxy } = await loadProxy();

            for (let i = 0; i < 20; i++) {
                const path = i % 2 === 0 ? '/sale/opengraph-image' : '/hostinger/opengraph-image';
                const res = proxy(
                    makeRequest(path, {
                        method: 'GET',
                        headers: { 'x-real-ip': '203.0.113.55' },
                    })
                );
                expect(res.status).toBe(200);
            }

            const blocked = proxy(
                makeRequest('/sale/opengraph-image', {
                    method: 'GET',
                    headers: { 'x-real-ip': '203.0.113.55' },
                })
            );
            expect(blocked.status).toBe(429);
            expect(blocked.headers.get('retry-after')).toBe('60');
            expect(blocked.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'");

            // Different IP still allowed
            const otherIp = proxy(
                makeRequest('/hostinger/opengraph-image', {
                    method: 'GET',
                    headers: { 'x-real-ip': '198.51.100.77' },
                })
            );
            expect(otherIp.status).toBe(200);
        });
    });

    describe('centralized API CSRF defense-in-depth', () => {
        it('rejects cross-site and same-site Sec-Fetch-Site headers on state-changing API requests with 403', async () => {
            const { proxy } = await loadProxy();

            for (const secFetchSite of ['cross-site', 'same-site']) {
                const response = proxy(
                    makeRequest('/api/profile', {
                        method: 'PUT',
                        headers: {
                            origin: 'http://localhost:3000',
                            'sec-fetch-site': secFetchSite,
                            'content-type': 'application/json',
                        },
                    })
                );

                expect(response.status).toBe(403);
                expect(await response.json()).toEqual({ error: 'Forbidden' });
                expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'");
            }
        });

        it('rejects mismatched, null, and scheme-downgraded Origin headers with 403', async () => {
            const { proxy } = await loadProxy();

            const mismatched = proxy(
                makeRequest('/api/profile', {
                    method: 'PUT',
                    headers: {
                        origin: 'https://evil.example',
                        'sec-fetch-site': 'same-origin',
                        'content-type': 'application/json',
                    },
                })
            );
            expect(mismatched.status).toBe(403);

            const nullOrigin = proxy(
                makeRequest('/api/contact', {
                    method: 'POST',
                    headers: {
                        origin: 'null',
                        'content-type': 'application/json',
                    },
                })
            );
            expect(nullOrigin.status).toBe(403);

            const schemeDowngrade = proxy(
                makeRequest(
                    '/api/profile',
                    {
                        method: 'PUT',
                        headers: {
                            host: 'milerdev.com',
                            'x-forwarded-proto': 'https',
                            origin: 'http://milerdev.com',
                            'content-type': 'application/json',
                        },
                    },
                    'http://0.0.0.0:8080'
                )
            );
            expect(schemeDowngrade.status).toBe(403);
        });

        it('accepts valid same-origin JSON mutations locally, behind Railway proxy, and via configured AUTH_URL', async () => {
            vi.stubEnv('AUTH_URL', 'https://milerdev.com');
            const { proxy } = await loadProxy();

            const localOk = proxy(
                makeRequest('/api/profile', {
                    method: 'PUT',
                    headers: {
                        origin: 'http://localhost:3000',
                        'sec-fetch-site': 'same-origin',
                        'content-type': 'application/json; charset=utf-8',
                    },
                })
            );
            expect(localOk.status).toBe(200);

            const railwayOk = proxy(
                makeRequest(
                    '/api/admin/users/user-1',
                    {
                        method: 'PATCH',
                        headers: {
                            host: 'milerdev.com',
                            'x-forwarded-proto': 'https',
                            origin: 'https://milerdev.com',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'application/json',
                        },
                    },
                    'http://0.0.0.0:8080'
                )
            );
            expect(railwayOk.status).toBe(200);
        });

        it('rejects spoofed Host and X-Forwarded-Proto origins in production when canonical origin env is set', async () => {
            vi.stubEnv('NODE_ENV', 'production');
            vi.stubEnv('AUTH_URL', 'https://milerdev.com');
            const { proxy } = await loadProxy();

            const canonicalOk = proxy(
                makeRequest(
                    '/api/profile',
                    {
                        method: 'PUT',
                        headers: {
                            host: 'milerdev.com',
                            'x-forwarded-proto': 'https',
                            origin: 'https://milerdev.com',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'application/json',
                        },
                    },
                    'https://milerdev.com'
                )
            );
            expect(canonicalOk.status).toBe(200);

            const spoofedHost = proxy(
                makeRequest(
                    '/api/profile',
                    {
                        method: 'PUT',
                        headers: {
                            host: 'evil.example',
                            'x-forwarded-proto': 'https',
                            origin: 'https://evil.example',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'application/json',
                        },
                    },
                    'https://milerdev.com'
                )
            );
            expect(spoofedHost.status).toBe(403);

            const spoofedProto = proxy(
                makeRequest(
                    '/api/profile',
                    {
                        method: 'PUT',
                        headers: {
                            host: 'milerdev.com',
                            'x-forwarded-proto': 'http',
                            origin: 'http://milerdev.com',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'application/json',
                        },
                    },
                    'https://milerdev.com'
                )
            );
            expect(spoofedProto.status).toBe(403);

            const loopbackOk = proxy(
                makeRequest(
                    '/api/profile',
                    {
                        method: 'PUT',
                        headers: {
                            host: '127.0.0.1:3100',
                            origin: 'http://127.0.0.1:3100',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'application/json',
                        },
                    },
                    'http://127.0.0.1:3100'
                )
            );
            expect(loopbackOk.status).toBe(200);
        });

        it('enforces CSRF Origin and JSON Content-Type on custom /api/auth/* routes', async () => {
            const { proxy } = await loadProxy();

            for (const pathname of [
                '/api/auth/change-password',
                '/api/auth/register',
                '/api/auth/register/confirm',
                '/api/auth/reset-password',
                '/api/auth/reset-password/confirm',
            ]) {
                const crossOrigin = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'https://attacker.example',
                            'content-type': 'application/json',
                        },
                    })
                );
                expect(crossOrigin.status, `${pathname} cross-origin`).toBe(403);

                const wrongContentType = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'http://localhost:3000',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'text/plain',
                        },
                    })
                );
                expect(wrongContentType.status, `${pathname} text/plain`).toBe(415);

                const valid = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'http://localhost:3000',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'application/json',
                        },
                    })
                );
                expect(valid.status, `${pathname} valid`).toBe(200);
            }
        });

        it('rejects text/plain, form-urlencoded, and missing Content-Type on JSON API mutations with 415', async () => {
            const { proxy } = await loadProxy();

            for (const contentType of ['text/plain', 'application/x-www-form-urlencoded', undefined]) {
                const headers: Record<string, string> = {
                    origin: 'http://localhost:3000',
                    'sec-fetch-site': 'same-origin',
                };
                if (contentType) headers['content-type'] = contentType;

                const response = proxy(
                    makeRequest('/api/enrollments', {
                        method: 'POST',
                        headers,
                    })
                );

                expect(response.status).toBe(415);
                expect(await response.json()).toEqual({ error: 'Unsupported Media Type' });
            }
        });

        it('allows bodyless same-origin DELETE without Content-Type while rejecting non-JSON or cross-site DELETE', async () => {
            const { proxy } = await loadProxy();

            const validDelete = proxy(
                makeRequest('/api/admin/tags/tag-1', {
                    method: 'DELETE',
                    headers: {
                        origin: 'http://localhost:3000',
                        'sec-fetch-site': 'same-origin',
                    },
                })
            );
            expect(validDelete.status).toBe(200);

            const wrongTypeDelete = proxy(
                makeRequest('/api/admin/tags/tag-1', {
                    method: 'DELETE',
                    headers: {
                        origin: 'http://localhost:3000',
                        'sec-fetch-site': 'same-origin',
                        'content-type': 'text/plain',
                    },
                })
            );
            expect(wrongTypeDelete.status).toBe(415);

            const crossOriginDelete = proxy(
                makeRequest('/api/admin/tags/tag-1', {
                    method: 'DELETE',
                    headers: {
                        origin: 'https://evil.example',
                    },
                })
            );
            expect(crossOriginDelete.status).toBe(403);
        });

        it('allows same-origin bounded multipart/form-data on upload and slip verify endpoints while blocking wrong types, oversized/unbounded payloads, and cross-site', async () => {
            const { proxy } = await loadProxy();

            for (const [pathname, maxBytes] of [
                ['/api/upload', 11 * 1024 * 1024],
                ['/api/slip/verify', 6 * 1024 * 1024],
                ['/api/bundles/slip/verify', 6 * 1024 * 1024],
            ] as const) {
                const validMultipart = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'http://localhost:3000',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'multipart/form-data; boundary=----WebKitFormBoundary123',
                            'content-length': '1024',
                        },
                    })
                );
                expect(validMultipart.status, `${pathname} valid multipart`).toBe(200);

                const missingLength = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'http://localhost:3000',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'multipart/form-data; boundary=----WebKitFormBoundary123',
                        },
                    })
                );
                expect(missingLength.status, `${pathname} missing content-length`).toBe(413);

                const chunked = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'http://localhost:3000',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'multipart/form-data; boundary=----WebKitFormBoundary123',
                            'transfer-encoding': 'chunked',
                        },
                    })
                );
                expect(chunked.status, `${pathname} chunked`).toBe(413);

                const oversized = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'http://localhost:3000',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'multipart/form-data; boundary=----WebKitFormBoundary123',
                            'content-length': String(maxBytes + 1),
                        },
                    })
                );
                expect(oversized.status, `${pathname} oversized`).toBe(413);
                expect(oversized.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'");

                const wrongType = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'http://localhost:3000',
                            'sec-fetch-site': 'same-origin',
                            'content-type': 'text/plain',
                        },
                    })
                );
                expect(wrongType.status, `${pathname} text/plain`).toBe(415);

                const crossSite = proxy(
                    makeRequest(pathname, {
                        method: 'POST',
                        headers: {
                            origin: 'https://evil.example',
                            'sec-fetch-site': 'cross-site',
                            'content-type': 'multipart/form-data; boundary=----WebKitFormBoundary123',
                            'content-length': '1024',
                        },
                    })
                );
                expect(crossSite.status, `${pathname} cross-site`).toBe(403);
            }
        });

        it('bypasses CSRF checks on /api/stripe/webhook and allows non-browser JSON POSTs without Origin (Playwright APIRequestContext)', async () => {
            const { proxy } = await loadProxy();

            const stripeWebhook = proxy(
                makeRequest('/api/stripe/webhook', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        'stripe-signature': 't=123,v1=abc',
                    },
                })
            );
            expect(stripeWebhook.status).toBe(200);

            const nonBrowserJson = proxy(
                makeRequest('/api/promptpay/intents', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        cookie: 'authjs.session-token=e2e-session',
                    },
                })
            );
            expect(nonBrowserJson.status).toBe(200);
        });
    });

    describe('private authenticated API Cache-Control and Vary headers', () => {
        it('sets Cache-Control: private, no-store and Vary: Cookie on admin and learner GET/HEAD APIs', async () => {
            const { proxy } = await loadProxy();

            for (const pathname of [
                '/api/admin/users',
                '/api/admin/users/export',
                '/api/admin/reports/export',
                '/api/enrollments',
                '/api/enrollments/check',
                '/api/enroll',
                '/api/progress',
                '/api/profile',
                '/api/payments',
                '/api/certificates',
                '/api/certificates/cert-1',
                '/api/learning/continue',
                '/api/promptpay/intents',
            ]) {
                for (const method of ['GET', 'HEAD'] as const) {
                    const response = proxy(makeRequest(pathname, { method }));

                    expect(response.status, `${method} ${pathname}`).toBe(200);
                    expect(response.headers.get('cache-control'), `${method} ${pathname}`).toBe('private, no-store');
                    expect(response.headers.get('vary'), `${method} ${pathname}`).toContain('Cookie');
                }
            }
        });

        it('does not force private no-store cache headers on public GET APIs', async () => {
            const { proxy } = await loadProxy();

            for (const pathname of ['/api/courses', '/api/bundles', '/api/health']) {
                const response = proxy(makeRequest(pathname, { method: 'GET' }));

                expect(response.status).toBe(200);
                expect(response.headers.get('cache-control')).toBeNull();
                expect(response.headers.get('vary')).toBeNull();
            }
        });
    });
});
