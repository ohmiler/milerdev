import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

function makeRequest(
    pathname: string,
    init?: ConstructorParameters<typeof NextRequest>[1]
): NextRequest {
    return new NextRequest(new URL(pathname, 'http://localhost:3000'), init);
}

async function loadProxy() {
    vi.resetModules();
    return import('@/proxy');
}

describe('proxy', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.useRealTimers();
    });

    it('returns 404 before Next logs malformed Server Action probes', async () => {
        const { proxy } = await loadProxy();

        const response = proxy(
            makeRequest('/login', {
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
        expect(await response.text()).toBe('Server action not found.');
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

    it('continues provider-specific auth sign-in POSTs', async () => {
        const { proxy } = await loadProxy();

        const response = proxy(
            makeRequest('/api/auth/signin/google', {
                method: 'POST',
                headers: {
                    'content-type': 'application/x-www-form-urlencoded',
                },
            })
        );

        expect(response.status).toBe(200);
        expect(response.headers.get('x-milerdev-blocked')).toBeNull();
    });

    it('continues normal POST requests without a Server Action header', async () => {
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

    it('omits unsafe-eval and http: img-src from CSP in production', async () => {
        vi.stubEnv('NODE_ENV', 'production');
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

        const directives = Object.fromEntries(
            csp!.split('; ').map((directive) => {
                const [name, ...sources] = directive.split(/\s+/);
                return [name, sources];
            })
        );

        expect(directives['script-src']).toContain("'self'");
        expect(directives['script-src']).toContain("'unsafe-inline'");
        expect(directives['script-src']).toContain('https://js.stripe.com');
        expect(directives['script-src']).toContain('https://player.bunnycdn.com');
        expect(directives['script-src']).not.toContain("'unsafe-eval'");

        expect(directives['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https:']);
        expect(directives['img-src']).not.toContain('http:');

        expect(response.headers.get('strict-transport-security')).toBe(
            'max-age=31536000; includeSubDomains; preload'
        );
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

        const directives = Object.fromEntries(
            csp!.split('; ').map((directive) => {
                const [name, ...sources] = directive.split(/\s+/);
                return [name, sources];
            })
        );

        expect(directives['script-src']).toContain("'unsafe-eval'");
        expect(directives['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https:', 'http:']);
        expect(response.headers.get('strict-transport-security')).toBeNull();
    });

    it('omits document CSP headers on non-HTML API requests', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        const { proxy } = await loadProxy();

        const response = proxy(
            makeRequest('/api/health', {
                method: 'GET',
                headers: {
                    accept: 'application/json',
                },
            })
        );

        expect(response.headers.get('content-security-policy')).toBeNull();
        expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    });
});
