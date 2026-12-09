import { after, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { getClientIP, getClientThrottleKey, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import { turnstileRejectedResponse, verifyTurnstileToken } from '@/lib/security/turnstile';
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { REGISTRATION_ACCEPTED, requestEmailRegistration } from '@/lib/auth/email-registration';
import { logError } from '@/lib/error-handler';

const schema = z.object({
    email: z.string().trim().email('รูปแบบอีเมลไม่ถูกต้อง').max(255),
    callbackUrl: z.unknown().optional(),
    turnstileToken: z.string().max(2048).optional(),
});

export async function POST(request: Request) {
    try {
        const throttleKey = getClientThrottleKey(request);
        for (const limit of [
            { namespace: 'register', ...rateLimits.auth },
            { namespace: 'register-ip-hour', maxRequests: 15, windowMs: 60 * 60 * 1000 },
            { namespace: 'register-ip-day', maxRequests: 50, windowMs: 24 * 60 * 60 * 1000 },
        ]) {
            const ipLimit = await consumeAuthRateLimit({
                ...limit,
                identifier: throttleKey,
            }).catch(() => null);
            if (!ipLimit) return authRateLimitUnavailableResponse();
            if (!ipLimit.success) return rateLimitResponse(ipLimit.resetTime);
        }
        const validation = schema.safeParse(await request.json().catch(() => null));
        if (!validation.success) return NextResponse.json({ error: 'กรุณากรอกอีเมลให้ถูกต้อง' }, { status: 400 });
        const turnstile = await verifyTurnstileToken({
            token: validation.data.turnstileToken,
            expectedAction: 'register',
            clientIp: getClientIP(request),
        });
        if (!turnstile.ok) return turnstileRejectedResponse();
        const email = validation.data.email.toLowerCase();
        const identifier = createHash('sha256').update(email).digest('hex');
        // Same neutral response for all account states and mailbox throttling.
        for (const limit of [
            { namespace: 'register-email-minute', maxRequests: 1, windowMs: 60_000 },
            { namespace: 'register-email-hour', maxRequests: 3, windowMs: 3_600_000 },
        ]) {
            const result = await consumeAuthRateLimit({ ...limit, identifier }).catch(() => null);
            if (!result) return authRateLimitUnavailableResponse();
            if (!result.success) return NextResponse.json(REGISTRATION_ACCEPTED);
        }
        // Global circuit breaker — cap total registration emails across all IPs to protect Resend quota.
        const globalLimit = await consumeAuthRateLimit({
            namespace: 'register-global-hour',
            identifier: 'all',
            maxRequests: 120,
            windowMs: 3_600_000,
        }).catch(() => null);
        if (!globalLimit) return authRateLimitUnavailableResponse();
        if (!globalLimit.success) return rateLimitResponse(globalLimit.resetTime);
        // Ignore password/name/role from old clients: the mailbox holder must
        // choose fresh credentials when redeeming the emailed token.
        // The work depends on whether the email already has an account: a new address waits for
        // database writes and an email provider round trip, an existing one returns after one read.
        // It runs after the neutral response is sent, so the response time is the same for both.
        const callbackUrl = validation.data.callbackUrl;
        after(() => requestEmailRegistration(email, callbackUrl).catch((error) => {
            logError(error, { action: 'auth.registration.request_failed' });
        }));
        return NextResponse.json(REGISTRATION_ACCEPTED);
    } catch {
        console.error('[Registration] Request failed');
        return NextResponse.json({ error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' }, { status: 500 });
    }
}
