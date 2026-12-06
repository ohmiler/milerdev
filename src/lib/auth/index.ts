import "server-only";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { verifyPassword } from "@/lib/auth/password-storage";
import { and, eq } from "drizzle-orm";
import { authorizeGoogleSignIn, createGoogleProvider, getGoogleLinkingRequestContext } from "@/lib/auth/google";
import { applyJwtSessionPolicy, exposeAuthorizedSession } from "@/lib/auth/session";
import { isSessionRevoked, revokeSessionToken } from "@/lib/auth/revoked-sessions";
import { authorizeCredentials } from "@/lib/auth/credentials";
import { consumeAuthRateLimit } from "@/lib/auth/rate-limit";
import { resolveSafeAuthRedirect } from "@/lib/auth/safe-auth-return";
import { restrictAccountLinking } from "@/lib/auth/account-linking";
import { logError } from "@/lib/error-handler";

const EXPECTED_AUTH_ERROR_TYPES = new Set(["CredentialsSignin", "MissingCSRF"]);

function isLocalHttpUrl(rawUrl: string | undefined): boolean {
    if (!rawUrl) return false;
    try {
        const parsed = new URL(rawUrl.trim());
        return parsed.protocol === "http:"
            && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
    } catch {
        return false;
    }
}

export function shouldUseSecureAuthCookies(
    env: { NODE_ENV?: string; AUTH_URL?: string; NEXTAUTH_URL?: string; E2E_LOCAL_MODE?: string } = process.env,
): boolean {
    if (env.NODE_ENV !== "production") {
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
    return typeof maybeTypedError.type === "string" ? maybeTypedError.type : error.name;
}

export function normalizeAuthErrorType(type: string): string {
    const normalized = type
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");

    return (normalized || "unknown").slice(0, 64);
}

export function logAuthError(error: Error): void {
    const type = getAuthErrorType(error);

    if (EXPECTED_AUTH_ERROR_TYPES.has(type)) {
        if (process.env.NODE_ENV !== "production") {
            console.warn(`[auth][expected] ${type}: ${error.message}`);
        }
        return;
    }

    logError(error, { action: `auth.${normalizeAuthErrorType(type)}_failed` });
}

export const { handlers, signIn, signOut, auth } = NextAuth((request) => ({
    trustHost: true,
    useSecureCookies: shouldUseSecureAuthCookies(),
    logger: {
        error: logAuthError,
    },
    adapter: restrictAccountLinking(DrizzleAdapter(db, {
        usersTable: schema.users,
        accountsTable: schema.accounts,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)),
    session: {
        strategy: "jwt",
        maxAge: 7 * 24 * 60 * 60, // 7 days
    },
    providers: [
        ...(process.env.AUTH_GOOGLE_ID ? [createGoogleProvider({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET!,
        })] : []),
        Credentials({
            name: "credentials",
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
            },
            async authorize(credentials, request) {
                return authorizeCredentials(credentials, request, {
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
                    comparePassword: (password, passwordHash) => verifyPassword(
                        password,
                        passwordHash
                    ),
                });
            },
        }),
    ],
    callbacks: {
        async redirect({ url, baseUrl }) {
            const { recoveryRedirect } = getGoogleLinkingRequestContext(request);
            // Only this server-built recovery URL may enter an auth page.
            // Ordinary callback destinations still use the existing loop guard.
            if (url === recoveryRedirect) return new URL(recoveryRedirect, baseUrl).toString();
            return resolveSafeAuthRedirect(url, baseUrl);
        },
        async signIn({ account, profile }) {
            if (account?.provider === "google") {
                const { hasSessionCookie, recoveryRedirect } = getGoogleLinkingRequestContext(request);
                const decision = await authorizeGoogleSignIn(profile, account.providerAccountId, {
                    hasSessionCookie,
                    loadLinkedUser: async (providerAccountId) => {
                        const linked = await db.query.accounts.findFirst({
                            where: and(
                                eq(schema.accounts.provider, "google"),
                                eq(schema.accounts.providerAccountId, providerAccountId),
                            ),
                            with: { user: { columns: { deactivatedAt: true } } },
                        });
                        return linked?.user;
                    },
                    loadUserByEmail: (email) => db.query.users.findFirst({
                        where: eq(schema.users.email, email),
                        columns: { deactivatedAt: true },
                    }),
                });
                return decision === "recover" ? recoveryRedirect : decision === "allow";
            }

            return true;
        },
        async jwt({ token, user, account }) {
            return applyJwtSessionPolicy({
                token,
                user,
                accountProvider: account?.provider,
                isSessionRevoked,
                loadUserState: async (userId) => db.query.users.findFirst({
                    where: eq(schema.users.id, userId),
                    columns: {
                        role: true,
                        sessionVersion: true,
                        deactivatedAt: true,
                    },
                }),
            });
        },
        async session({ session, token }) {
            return exposeAuthorizedSession(session, token);
        },
    },
    events: {
        async signOut(message) {
            if ("token" in message) {
                await revokeSessionToken(message.token);
            }
        },
    },
    pages: {
        signIn: "/login",
        error: "/login",
    },
}));
