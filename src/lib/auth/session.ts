import { randomUUID } from 'node:crypto';
import type { DefaultSession, Session, User } from 'next-auth';
import type { JWT } from 'next-auth/jwt';

const AUTH_ROLES = new Set(['student', 'instructor', 'admin']);
const MAX_FUTURE_ISSUED_AT_SKEW_SECONDS = 60;

export const ADMIN_MAX_SESSION_AGE_SECONDS = 24 * 60 * 60;
export const MEMBER_MAX_SESSION_AGE_SECONDS = 30 * 24 * 60 * 60;

export type AuthUserState = {
    role: string;
    sessionVersion: number;
    deactivatedAt: Date | null;
};

type ApplyJwtSessionPolicyParams = {
    token: JWT;
    user?: User;
    accountProvider?: string;
    loadUserState: (userId: string) => Promise<AuthUserState | null | undefined>;
    isSessionRevoked?: (sessionId: string) => Promise<boolean>;
    now?: () => number;
};

function isValidUserState(state: AuthUserState | null | undefined): state is AuthUserState {
    return !!state
        && AUTH_ROLES.has(state.role)
        && Number.isSafeInteger(state.sessionVersion)
        && state.sessionVersion >= 0
        && state.deactivatedAt === null;
}

function getTokenSessionVersion(token: JWT): number {
    return Number.isSafeInteger(token.sessionVersion) && token.sessionVersion >= 0
        ? token.sessionVersion
        : 0;
}

function resolveExistingSessionIssuedAt(token: JWT): number | null {
    const rawIssuedAt = token.sessionIssuedAt !== undefined ? token.sessionIssuedAt : token.iat;
    if (typeof rawIssuedAt !== 'number' || !Number.isFinite(rawIssuedAt) || rawIssuedAt <= 0) {
        return null;
    }
    return Math.floor(rawIssuedAt);
}

function readExistingSessionId(token: JWT): string | null {
    if (typeof token.sid !== 'string') return null;
    const trimmed = token.sid.trim();
    return trimmed.length > 0 ? trimmed : null;
}

/**
 * Bind the encrypted JWT to current database authorization state.
 *
 * Returning null makes Auth.js discard the token. Database errors intentionally
 * fail closed so an embedded admin role never becomes an authorization fallback.
 */
export async function applyJwtSessionPolicy({
    token,
    user,
    accountProvider,
    loadUserState,
    isSessionRevoked,
    now = Date.now,
}: ApplyJwtSessionPolicyParams): Promise<JWT | null> {
    const userId = user?.id ?? (typeof token.id === 'string' ? token.id : null);
    if (!userId) return null;

    const nowMs = now();
    if (!Number.isFinite(nowMs)) return null;
    const nowSeconds = Math.floor(nowMs / 1000);
    if (!Number.isSafeInteger(nowSeconds) || nowSeconds <= 0) return null;

    let currentState: AuthUserState | null | undefined;
    try {
        currentState = await loadUserState(userId);
    } catch {
        return null;
    }

    if (!isValidUserState(currentState)) return null;

    // A password login may finish after a concurrent reset. Do not upgrade
    // the credential proof to the newer version when issuing its first JWT.
    if (user && accountProvider === 'credentials'
        && (!Number.isSafeInteger(user.sessionVersion)
            || user.sessionVersion !== currentState.sessionVersion)) {
        return null;
    }

    // Existing tokens created before sessionVersion was introduced behave as
    // version zero. Once credentials rotate to version one, they are rejected.
    if (!user && getTokenSessionVersion(token) !== currentState.sessionVersion) {
        return null;
    }

    if (user) {
        token.sid = randomUUID();
        token.sessionIssuedAt = nowSeconds;
    } else {
        const issuedAt = resolveExistingSessionIssuedAt(token);
        if (issuedAt === null) {
            return null;
        }

        const maxAge = currentState.role === 'admin'
            ? ADMIN_MAX_SESSION_AGE_SECONDS
            : MEMBER_MAX_SESSION_AGE_SECONDS;
        if (nowSeconds - issuedAt >= maxAge || issuedAt > nowSeconds + MAX_FUTURE_ISSUED_AT_SKEW_SECONDS) {
            return null;
        }

        const existingSid = readExistingSessionId(token);
        if (existingSid && isSessionRevoked) {
            let revoked: boolean;
            try {
                revoked = await isSessionRevoked(existingSid);
            } catch {
                return null;
            }
            if (revoked) {
                return null;
            }
        }

        token.sid = existingSid ?? randomUUID();
        token.sessionIssuedAt = issuedAt;
    }

    token.id = userId;
    token.role = currentState.role;
    token.sessionVersion = currentState.sessionVersion;

    return token;
}

export function exposeAuthorizedSession(
    session: Session,
    token: JWT
): Session | DefaultSession {
    if (!session.user || typeof token.id !== 'string' || typeof token.role !== 'string') {
        return { ...session, user: undefined };
    }

    session.user.id = token.id;
    session.user.role = token.role;
    return session;
}
