import "server-only";

import { createId } from '@paralleldrive/cuid2';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { toNextJsHandler } from 'better-auth/next-js';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';

import { authorizeCredentials } from '@/lib/auth/credentials';
import { verifyPassword } from '@/lib/auth/password-storage';
import { consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { isAuthorizedDatabaseSession } from '@/lib/auth/session';
import type { AppSession } from '@/lib/auth/types';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import { getClientIPFromHeaders } from '@/lib/security/client-ip';

const EXPECTED_AUTH_ERROR_TYPES = new Set(['CredentialsSignin', 'MissingCSRF']);
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60;

// Better Auth mounts many default endpoints (e.g. /update-user, /get-session, /get-access-token)
// that bypass MilerDev's profile validation, rate limits, and 24h admin session ceiling.
// Keep them disabled at the router level in addition to the route handler allowlist.
export const DISABLED_BETTER_AUTH_PATHS = [
    '/update-user',
    '/update-session',
    '/get-session',
    '/list-sessions',
    '/revoke-session',
    '/revoke-sessions',
    '/revoke-other-sessions',
    '/link-social',
    '/unlink-account',
    '/list-accounts',
    '/get-access-token',
    '/refresh-token',
    '/account-info',
    '/sign-up/email',
    '/sign-in/email',
    '/change-email',
    '/delete-user',
    '/request-password-reset',
    '/verify-password',
    '/send-verification-email',
    '/verify-email',
] as const;

export function stripPersistedOAuthTokens<T extends Record<string, unknown>>(account: T): T {
    return {
        ...account,
        accessToken: null,
        refreshToken: null,
        idToken: null,
        accessTokenExpiresAt: null,
        refreshTokenExpiresAt: null,
    };
}

function isLocalHttpUrl(rawUrl: string | undefined): boolean {
    if (!rawUrl) return false;
    try {
        const parsed = new URL(rawUrl.trim());
        return parsed.protocol === 'http:'
            && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
    } catch {
        return false;
    }
}

export function shouldUseSecureAuthCookies(
    env: { NODE_ENV?: string; AUTH_URL?: string; NEXTAUTH_URL?: string; E2E_LOCAL_MODE?: string } = process.env,
): boolean {
    if (env.NODE_ENV !== 'production') {
        return false;
    }

    if (env.E2E_LOCAL_MODE === "1") {
        return false;
    }

    const configuredAuthUrls = [env.AUTH_URL, env.NEXTAUTH_URL]
        .filter((value): value is string => Boolean(value?.trim()));

    if (configuredAuthUrls.length > 0 && configuredAuthUrls.every((url) => isLocalHttpUrl(url))) {
        return false;
    }

    return true;
}

function getAuthErrorType(error: Error): string {
    const maybeTypedError = error as Error & { type?: unknown };
    return typeof maybeTypedError.type === 'string' ? maybeTypedError.type : error.name;
}

export function normalizeAuthErrorType(type: string): string {
    const normalized = type
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

    return (normalized || 'unknown').slice(0, 64);
}

export function logAuthError(error: Error): void {
    const type = getAuthErrorType(error);

    if (EXPECTED_AUTH_ERROR_TYPES.has(type)) {
        if (process.env.NODE_ENV !== 'production') {
            console.warn(`[auth][expected] ${type}: ${error.message}`);
        }
        return;
    }

    logError(error, { action: `auth.${normalizeAuthErrorType(type)}_failed` });
}

function resolveAuthBaseUrl(): string | undefined {
    for (const candidate of [
        process.env.BETTER_AUTH_URL,
        process.env.AUTH_URL,
        process.env.NEXTAUTH_URL,
        process.env.NEXT_PUBLIC_APP_URL,
    ]) {
        const trimmed = candidate?.trim();
        if (trimmed) return trimmed.replace(/\/+$/, '');
    }
    if (process.env.NEXT_PHASE === 'phase-production-build') {
        return 'https://milerdev.com';
    }
    return undefined;
}

function resolveTrustedOrigins(request?: Request): string[] {
    const origins = new Set<string>();
    for (const candidate of [
        process.env.AUTH_URL,
        process.env.NEXTAUTH_URL,
        process.env.NEXT_PUBLIC_APP_URL,
    ]) {
        if (!candidate?.trim()) continue;
        try {
            origins.add(new URL(candidate.trim()).origin);
        } catch {
            // ignore invalid env URLs
        }
    }

    if (request) {
        try {
            const reqOrigin = new URL(request.url).origin;
            if (isLocalHttpUrl(reqOrigin) || process.env.NODE_ENV !== 'production') {
                origins.add(reqOrigin);
            }
        } catch {
            // ignore
        }
    }

    return [...origins];
}

const credentialsSigninPlugin = {
    id: 'milerdev-credentials',
    endpoints: {
        credentialsSignin: createAuthEndpoint(
            '/credentials/signin',
            { method: 'POST' },
            async (ctx) => {
                const body = (ctx.body && typeof ctx.body === 'object')
                    ? ctx.body as { email?: unknown; password?: unknown }
                    : {};
                const req = ctx.request ?? new Request('http://127.0.0.1/api/auth/credentials/signin', {
                    method: 'POST',
                    headers: ctx.headers ?? undefined,
                });

                const authorized = await authorizeCredentials(body, req, {
                    consumeRateLimit: consumeAuthRateLimit,
                    findUserByEmail: async (email) => db.query.users.findFirst({
                        where: eq(schema.users.email, email),
                        columns: {
                            id: true,
                            email: true,
                            name: true,
                            role: true,
                            passwordHash: true,
                            deactivatedAt: true,
                            sessionVersion: true,
                        },
                    }),
                    comparePassword: (password, passwordHash) => verifyPassword(password, passwordHash),
                });

                if (!authorized) {
                    throw ctx.error('UNAUTHORIZED', { message: 'CredentialsSignin' });
                }

                // Re-check live user state so a concurrent password reset or deactivation
                // cannot race a just-verified credential into a fresh session.
                const liveUser = await db.query.users.findFirst({
                    where: eq(schema.users.id, authorized.id),
                    columns: {
                        id: true,
                        email: true,
                        name: true,
                        avatarUrl: true,
                        role: true,
                        sessionVersion: true,
                        deactivatedAt: true,
                        emailVerified: true,
                        createdAt: true,
                        updatedAt: true,
                    },
                });

                if (
                    !liveUser
                    || liveUser.deactivatedAt !== null
                    || liveUser.sessionVersion !== authorized.sessionVersion
                ) {
                    throw ctx.error('UNAUTHORIZED', { message: 'CredentialsSignin' });
                }

                const createdSession = await ctx.context.internalAdapter.createSession(
                    liveUser.id,
                    false,
                    {
                        ipAddress: getClientIPFromHeaders(ctx.headers ?? new Headers()),
                        userAgent: ctx.headers?.get('user-agent') ?? null,
                    },
                );

                await setSessionCookie(ctx, {
                    session: createdSession,
                    user: {
                        id: liveUser.id,
                        email: liveUser.email,
                        name: liveUser.name ?? '',
                        image: liveUser.avatarUrl,
                        emailVerified: liveUser.emailVerified,
                        createdAt: liveUser.createdAt ?? new Date(),
                        updatedAt: liveUser.updatedAt ?? new Date(),
                    },
                });

                return ctx.json({ ok: true });
            },
        ),
    },
};

export const authServer = betterAuth({
    appName: 'MilerDev',
    basePath: '/api/auth',
    baseURL: resolveAuthBaseUrl(),
    disabledPaths: [...DISABLED_BETTER_AUTH_PATHS],
    secret:
        process.env.AUTH_SECRET
        || process.env.BETTER_AUTH_SECRET
        || (process.env.NODE_ENV !== 'production' ? 'milerdev-local-dev-secret-minimum-32-chars' : undefined),
    trustedOrigins: resolveTrustedOrigins,
    database: drizzleAdapter(db, {
        provider: 'sqlite',
        schema: {
            user: schema.users,
            account: schema.accounts,
            session: schema.authSessions,
            verification: schema.authVerifications,
        },
    }),
    user: {
        fields: {
            image: 'avatarUrl',
        },
        additionalFields: {
            role: {
                type: 'string',
                required: false,
                defaultValue: 'student',
                input: false,
            },
            sessionVersion: {
                type: 'number',
                required: false,
                defaultValue: 0,
                input: false,
            },
            deactivatedAt: {
                type: 'date',
                required: false,
                input: false,
            },
            emailVerifiedAt: {
                type: 'date',
                required: false,
                input: false,
            },
        },
    },
    account: {
        updateAccountOnSignIn: false,
        accountLinking: {
            enabled: false,
        },
        fields: {
            accountId: 'providerAccountId',
            providerId: 'provider',
            accessToken: 'access_token',
            refreshToken: 'refresh_token',
            idToken: 'id_token',
        },
    },
    session: {
        expiresIn: SESSION_MAX_AGE_SECONDS,
        updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    socialProviders: process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
        ? {
            google: {
                clientId: process.env.AUTH_GOOGLE_ID,
                clientSecret: process.env.AUTH_GOOGLE_SECRET,
            },
        }
        : undefined,
    databaseHooks: {
        user: {
            create: {
                before: async (user) => {
                    // Only social sign-ups (Google) flow through Better Auth's user creation hook.
                    // Reject unverified provider emails before persisting a new account.
                    if (user.emailVerified !== true) {
                        return false;
                    }
                    if (!(user as Record<string, unknown>).emailVerifiedAt) {
                        return {
                            data: {
                                ...user,
                                emailVerifiedAt: new Date(),
                            },
                        };
                    }
                    return { data: user };
                },
            },
        },
        account: {
            create: {
                before: async (account) => ({
                    data: stripPersistedOAuthTokens(account),
                }),
            },
            update: {
                before: async (account) => ({
                    data: stripPersistedOAuthTokens(account),
                }),
            },
        },
        session: {
            create: {
                before: async (session) => {
                    const user = await db.query.users.findFirst({
                        where: eq(schema.users.id, session.userId),
                        columns: { deactivatedAt: true },
                    });
                    if (!user || user.deactivatedAt !== null) {
                        return false;
                    }
                    return { data: session };
                },
            },
        },
    },
    advanced: {
        useSecureCookies: shouldUseSecureAuthCookies(),
        database: {
            generateId: () => createId(),
            // Reads the session and its user in one query instead of two, one after the other.
            joins: true,
        },
    },
    plugins: [credentialsSigninPlugin],
});

export const handlers = toNextJsHandler(authServer);

export async function auth(requestHeaders?: Headers): Promise<AppSession | null> {
    let resolvedHeaders: Headers;
    try {
        resolvedHeaders = requestHeaders ?? new Headers(await headers());
    } catch {
        return null;
    }

    try {
        const result = await authServer.api.getSession({
            headers: resolvedHeaders,
        });
        if (!result?.session || !result?.user?.id) {
            return null;
        }

        const rawUser = result.user as typeof result.user & {
            role?: string;
            sessionVersion?: number;
            deactivatedAt?: Date | string | null;
        };
        const deactivatedAt = rawUser.deactivatedAt
            ? (rawUser.deactivatedAt instanceof Date ? rawUser.deactivatedAt : new Date(rawUser.deactivatedAt))
            : null;

        const valid = isAuthorizedDatabaseSession({
            user: {
                role: typeof rawUser.role === 'string' ? rawUser.role : 'student',
                sessionVersion: typeof rawUser.sessionVersion === 'number' ? rawUser.sessionVersion : 0,
                deactivatedAt,
            },
            sessionCreatedAt: result.session.createdAt,
        });

        if (!valid) {
            return null;
        }

        const expiresAt = result.session.expiresAt instanceof Date
            ? result.session.expiresAt
            : new Date(result.session.expiresAt);

        return {
            user: {
                id: result.user.id,
                email: result.user.email ?? null,
                name: result.user.name ?? null,
                image: result.user.image ?? null,
                role: typeof rawUser.role === 'string' ? rawUser.role : 'student',
            },
            expires: expiresAt.toISOString(),
        };
    } catch (error) {
        if (error instanceof Error) {
            logAuthError(error);
        }
        return null;
    }
}
