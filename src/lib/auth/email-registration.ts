import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { hashNewPassword } from '@/lib/auth/password-storage';
import { and, asc, eq, gt, inArray, lte } from 'drizzle-orm';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import { emailRegistrations, users } from '@/lib/db/schema';
import { sendRegistrationVerificationEmail } from '@/lib/notifications/email';
import { createAuthReturnHref, resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';

export const REGISTRATION_TTL_MS = 30 * 60 * 1000;
export const REGISTRATION_ACCEPTED = { message: 'ตรวจสอบคำขอแล้ว', retryAfterSeconds: 60 };
export const EXPIRED_REGISTRATION_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
export const EXPIRED_REGISTRATION_CLEANUP_BATCH_SIZE = 100;
export const hashRegistrationToken = (token: string) => createHash('sha256').update(token).digest('hex');

let nextExpiredCleanupAt = 0;

export async function cleanupExpiredEmailRegistrations(now: Date = new Date()): Promise<boolean> {
    const nowMs = now.getTime();
    if (!Number.isFinite(nowMs) || nowMs < nextExpiredCleanupAt) return false;

    nextExpiredCleanupAt = nowMs + EXPIRED_REGISTRATION_CLEANUP_INTERVAL_MS;

    const expiredRows = await db
        .select({ tokenHash: emailRegistrations.tokenHash })
        .from(emailRegistrations)
        .where(lte(emailRegistrations.expiresAt, now))
        .orderBy(asc(emailRegistrations.expiresAt))
        .limit(EXPIRED_REGISTRATION_CLEANUP_BATCH_SIZE);

    if (expiredRows.length > 0) {
        await db
            .delete(emailRegistrations)
            .where(inArray(emailRegistrations.tokenHash, expiredRows.map((row) => row.tokenHash)));
    }

    return true;
}

export async function requestEmailRegistration(email: string, callbackUrl: unknown) {
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) return;
    const token = randomBytes(32).toString('hex');
    const tokenHash = hashRegistrationToken(token);
    const { pathname: returnTo } = resolveSafeAuthReturn(callbackUrl);
    // Resends cannot revoke links already delivered or reserve a user identity.
    await db.delete(emailRegistrations).where(and(
        eq(emailRegistrations.email, email), lte(emailRegistrations.expiresAt, new Date()),
    ));
    await db.insert(emailRegistrations).values({
        tokenHash, email, returnTo, expiresAt: new Date(Date.now() + REGISTRATION_TTL_MS),
    });
    const sent = await sendRegistrationVerificationEmail({ email, token, returnTo }).catch(() => false);
    if (!sent) {
        await db.delete(emailRegistrations).where(eq(emailRegistrations.tokenHash, tokenHash));
        console.error('[Registration] Verification email delivery failed');
    }
    await cleanupExpiredEmailRegistrations().catch(() => undefined);
}

export async function completeEmailRegistration(token: string, name: string, password: string) {
    const tokenHash = hashRegistrationToken(token);
    const [pending] = await db.select().from(emailRegistrations).where(and(
        eq(emailRegistrations.tokenHash, tokenHash), gt(emailRegistrations.expiresAt, new Date()),
    )).limit(1);
    if (!pending) return null;
    const passwordHash = await hashNewPassword(password);
    // Atomic one-use claim, expiry rechecked after password screening and hashing.
    const claim = await db.delete(emailRegistrations).where(and(
        eq(emailRegistrations.tokenHash, tokenHash), gt(emailRegistrations.expiresAt, new Date()),
    ));
    if (getAffectedRows(claim) !== 1) return null;
    try {
        // Unique email arbitrates Google/signup races. Never update an
        // existing account's password, OAuth links, role or verification.
        await db.insert(users).values({
            email: pending.email, name, passwordHash, role: 'student', emailVerifiedAt: new Date(),
        });
        // The form signs the new member in with the password they just chose, through the normal
        // credentials sign-in and its limits, so it needs the token-bound email and destination.
        // This route itself still sets no session cookie.
        return {
            loginHref: createAuthReturnHref('/login', pending.returnTo),
            returnTo: resolveSafeAuthReturn(pending.returnTo).pathname,
            email: pending.email,
        };
    } catch (error) {
        if (isDuplicateKeyError(error)) return null;
        // Compensating restore so transient persistence failures do not burn the user's link.
        await db.insert(emailRegistrations).values({
            tokenHash: pending.tokenHash,
            email: pending.email,
            returnTo: pending.returnTo,
            expiresAt: pending.expiresAt,
        }).onConflictDoNothing().catch(() => undefined);
        throw error;
    }
}
