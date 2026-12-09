import { NextResponse } from 'next/server';
import { z } from 'zod';
import { CONTACT_TOPICS } from '@/lib/content/contact';
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { getClientIP, getClientThrottleKey, rateLimitResponse } from '@/lib/security/rate-limit';
import { turnstileRejectedResponse, verifyTurnstileToken } from '@/lib/security/turnstile';
import { sendContactNotification } from '@/lib/notifications/email';
import { logError } from '@/lib/error-handler';

const CONTACT_IP_RATE_LIMIT = {
    namespace: 'contact',
    maxRequests: 3,
    windowMs: 10 * 60 * 1000, // 10 minutes
} as const;

const CONTACT_GLOBAL_RATE_LIMIT = {
    namespace: 'contact-global',
    identifier: 'all',
    maxRequests: 30,
    windowMs: 60 * 60 * 1000, // 1 hour
} as const;

const contactSchema = z.object({
    name: z.string().trim().min(2, 'กรุณากรอกชื่อ').max(100),
    email: z.string().trim().email('อีเมลไม่ถูกต้อง').max(255),
    subject: z
        .string({ message: 'กรุณาเลือกหัวข้อ' })
        .refine((value) => !/[\r\n]/.test(value), 'หัวข้อไม่ถูกต้อง')
        .pipe(z.enum(CONTACT_TOPICS, { message: 'กรุณาเลือกหัวข้อที่ถูกต้อง' })),
    message: z.string().trim().min(10, 'กรุณากรอกข้อความอย่างน้อย 10 ตัวอักษร').max(5000),
    // Optional best-effort anti-spam fields (abuse protection is enforced via durable MySQL rate limits)
    _honey: z.string().max(200).optional(),
    _timestamp: z.number().finite().optional(),
    turnstileToken: z.string().max(2048).optional(),
}).strict();

export async function POST(request: Request) {
    try {
        // Durable per-IP rate limiting — 3 submissions per 10 minutes per IP
        const clientIP = getClientIP(request);
        const ipRateLimit = await consumeAuthRateLimit({
            ...CONTACT_IP_RATE_LIMIT,
            identifier: getClientThrottleKey(request),
        }).catch(() => null);

        if (!ipRateLimit) {
            return authRateLimitUnavailableResponse();
        }
        if (!ipRateLimit.success) {
            return rateLimitResponse(ipRateLimit.resetTime);
        }

        const body = await request.json().catch(() => null);
        const validation = contactSchema.safeParse(body);

        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
                { status: 400 }
            );
        }

        const turnstile = await verifyTurnstileToken({
            token: validation.data.turnstileToken,
            expectedAction: 'contact',
            clientIp: clientIP,
        });
        if (!turnstile.ok) {
            return turnstileRejectedResponse();
        }

        const { name, email, subject, message, _honey, _timestamp } = validation.data;

        // Anti-spam: Honeypot check
        if (_honey) {
            // Bot filled the hidden field — silently reject
            return NextResponse.json({ success: true });
        }

        // Optional non-security-critical bot heuristic when client supplies form load timestamp
        if (typeof _timestamp === 'number' && Date.now() - _timestamp < 3000) {
            return NextResponse.json({ success: true });
        }

        // Global circuit breaker — cap total contact notifications across all IPs
        const globalRateLimit = await consumeAuthRateLimit(CONTACT_GLOBAL_RATE_LIMIT).catch(() => null);
        if (!globalRateLimit) {
            return authRateLimitUnavailableResponse();
        }
        if (!globalRateLimit.success) {
            return rateLimitResponse(globalRateLimit.resetTime);
        }

        // Send email to admin via Resend (or SMTP fallback)
        await sendContactNotification({ name, email, subject, message, clientIP });

        return NextResponse.json({ success: true });
    } catch (error) {
        logError(error, { action: 'contact.handler_failed' });
        return NextResponse.json(
            { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
            { status: 500 }
        );
    }
}
