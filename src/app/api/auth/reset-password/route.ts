import { after, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { users } from '@/lib/db/schema';
import { and, eq, isNull, lte, or } from 'drizzle-orm';
import { z } from 'zod';
import { sendPasswordResetEmail } from '@/lib/notifications/email';
import { randomBytes, createHash } from 'crypto';
import { getClientIP, getClientThrottleKey, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import { turnstileRejectedResponse, verifyTurnstileToken } from '@/lib/security/turnstile';
import {
    authRateLimitUnavailableResponse,
    consumeAuthRateLimit,
} from '@/lib/auth/rate-limit';
import { resolveSafeAuthReturn, type SafeAuthReturnPath } from '@/lib/auth/safe-auth-return';
import { logError } from '@/lib/error-handler';

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const DUPLICATE_RESET_SUPPRESSION_MS = 5 * 60 * 1000;
const RESET_REQUEST_ACCEPTED = {
    message: 'ตรวจสอบคำขอแล้ว',
    retryAfterSeconds: DUPLICATE_RESET_SUPPRESSION_MS / 1000,
};

const resetSchema = z.object({
    email: z.string().trim().max(255, 'รูปแบบอีเมลไม่ถูกต้อง').email('รูปแบบอีเมลไม่ถูกต้อง'),
    callbackUrl: z.unknown().optional(),
    turnstileToken: z.string().max(2048).optional(),
});

export async function POST(request: Request) {
    try {
        // Rate limiting
        const throttleKey = getClientThrottleKey(request);
        const rateLimit = await consumeAuthRateLimit({
            namespace: 'reset',
            identifier: throttleKey,
            ...rateLimits.auth,
        }).catch(() => null);

        if (!rateLimit) {
            return authRateLimitUnavailableResponse();
        }
        
        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }

        const body = await request.json().catch(() => null);
        const validation = resetSchema.safeParse(body);

        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.issues[0]?.message || 'รูปแบบอีเมลไม่ถูกต้อง' },
                { status: 400 }
            );
        }

        const turnstile = await verifyTurnstileToken({
            token: validation.data.turnstileToken,
            expectedAction: 'forgot-password',
            clientIp: getClientIP(request),
        });
        if (!turnstile.ok) {
            return turnstileRejectedResponse();
        }

        const email = validation.data.email.toLowerCase();
        const emailIdentifier = createHash('sha256').update(email).digest('hex');

        // Same neutral response for all account states and mailbox throttling.
        for (const limit of [
            { namespace: 'reset-email-5m', maxRequests: 1, windowMs: DUPLICATE_RESET_SUPPRESSION_MS },
            { namespace: 'reset-email-hour', maxRequests: 3, windowMs: RESET_TOKEN_TTL_MS },
        ]) {
            const emailLimit = await consumeAuthRateLimit({
                ...limit,
                identifier: emailIdentifier,
            }).catch(() => null);

            if (!emailLimit) {
                return authRateLimitUnavailableResponse();
            }

            if (!emailLimit.success) {
                return NextResponse.json(RESET_REQUEST_ACCEPTED);
            }
        }

        // Global circuit breaker — cap total password-reset emails across all IPs.
        const globalLimit = await consumeAuthRateLimit({
            namespace: 'reset-global-hour',
            identifier: 'all',
            maxRequests: 120,
            windowMs: RESET_TOKEN_TTL_MS,
        }).catch(() => null);

        if (!globalLimit) {
            return authRateLimitUnavailableResponse();
        }
        if (!globalLimit.success) {
            return rateLimitResponse(globalLimit.resetTime);
        }

        const { pathname: returnTo } = resolveSafeAuthReturn(validation.data.callbackUrl);

        // What happens next depends on the account: a missing, deactivated or recently reset one
        // stops after one read, an active one waits for two writes and an email provider round
        // trip. It runs after the neutral response is sent, so the response time is the same for
        // every email.
        after(() => issuePasswordReset(email, returnTo).catch((error) => {
            logError(error, { action: 'auth.reset.request_failed' });
        }));

        return NextResponse.json(RESET_REQUEST_ACCEPTED);
    } catch {
        console.error('Password reset request failed');
        return NextResponse.json(
            { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
            { status: 500 }
        );
    }
}

/** Issues and emails a reset link when the email belongs to an active account without a fresh one. */
async function issuePasswordReset(email: string, returnTo: SafeAuthReturnPath): Promise<void> {
    // Check if user exists
    const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

    // No reset for a missing or deactivated account; the caller already answered the same way.
    if (!user || user.deactivatedAt !== null) {
        return;
    }

    const now = Date.now();
    const freshCutoff = new Date(now + RESET_TOKEN_TTL_MS - DUPLICATE_RESET_SUPPRESSION_MS);
    const resetExpiresAt = user.resetExpires?.getTime();
    const hasFreshResetToken =
        !!user.resetToken &&
        typeof resetExpiresAt === 'number' &&
        resetExpiresAt > freshCutoff.getTime();

    // Avoid invalidating the email that was just sent if the user taps submit twice
    // or requests another reset before the first message arrives.
    if (hasFreshResetToken) {
        return;
    }

    // Generate cryptographically secure reset token
    const resetToken = randomBytes(32).toString('hex');
    const resetTokenHash = createHash('sha256').update(resetToken).digest('hex');
    const resetExpires = new Date(now + RESET_TOKEN_TTL_MS);

    // Store hashed token in DB (plaintext sent to user via email).
    // The freshness predicate keeps concurrent duplicate requests from overwriting a fresh token.
    const issueResult = await db
        .update(users)
        .set({
            resetToken: resetTokenHash,
            resetExpires,
        })
        .where(and(
            eq(users.id, user.id),
            isNull(users.deactivatedAt),
            or(
                isNull(users.resetToken),
                isNull(users.resetExpires),
                lte(users.resetExpires, freshCutoff),
            ),
        ));

    if (getAffectedRows(issueResult) !== 1) {
        return;
    }

    if (user.email) {
        const emailSent = await sendPasswordResetEmail({
            email: user.email,
            name: user.name,
            resetToken,
            returnTo,
        });

        if (!emailSent) {
            await db
                .update(users)
                .set({
                    resetToken: null,
                    resetExpires: null,
                })
                .where(and(
                    eq(users.id, user.id),
                    eq(users.resetToken, resetTokenHash)
                ));

            console.error('[Reset] Password reset email delivery failed');
        }
    }
}
