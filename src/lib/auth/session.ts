const AUTH_ROLES = new Set(['student', 'instructor', 'admin']);
const MAX_FUTURE_ISSUED_AT_SKEW_SECONDS = 60;

export const ADMIN_MAX_SESSION_AGE_SECONDS = 24 * 60 * 60;
export const MEMBER_MAX_SESSION_AGE_SECONDS = 30 * 24 * 60 * 60;

export type AuthUserState = {
    role: string;
    sessionVersion: number;
    deactivatedAt: Date | null;
};

function isValidUserState(state: AuthUserState | null | undefined): state is AuthUserState {
    return !!state
        && AUTH_ROLES.has(state.role)
        && Number.isSafeInteger(state.sessionVersion)
        && state.sessionVersion >= 0
        && state.deactivatedAt === null;
}

/**
 * Validate a Better Auth database session against live user authorization state
 * and MilerDev's role-specific absolute session lifetime ceilings.
 */
export function isAuthorizedDatabaseSession(params: {
    user: AuthUserState | null | undefined;
    sessionCreatedAt: Date | string | number;
    now?: () => number;
}): boolean {
    if (!isValidUserState(params.user)) return false;

    const nowMs = (params.now ?? Date.now)();
    if (!Number.isFinite(nowMs) || nowMs <= 0) return false;
    const nowSeconds = Math.floor(nowMs / 1000);

    const createdAtMs = params.sessionCreatedAt instanceof Date
        ? params.sessionCreatedAt.getTime()
        : new Date(params.sessionCreatedAt).getTime();
    if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return false;
    const issuedAtSeconds = Math.floor(createdAtMs / 1000);

    const maxAge = params.user.role === 'admin'
        ? ADMIN_MAX_SESSION_AGE_SECONDS
        : MEMBER_MAX_SESSION_AGE_SECONDS;
    if (nowSeconds - issuedAtSeconds >= maxAge || issuedAtSeconds > nowSeconds + MAX_FUTURE_ISSUED_AT_SKEW_SECONDS) {
        return false;
    }

    return true;
}
