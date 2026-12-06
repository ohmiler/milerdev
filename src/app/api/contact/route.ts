import { NextResponse } from 'next/server';
import { z } from 'zod';
import { CONTACT_TOPICS } from '@/lib/content/contact';
import { checkRateLimit, getClientIP, getClientThrottleKey, rateLimitResponse } from '@/lib/security/rate-limit';
import { sendContactNotification } from '@/lib/notifications/email';
import { logError } from '@/lib/error-handler';

const contactSchema = z.object({
    name: z.string().trim().min(2, 'กรุณากรอกชื่อ').max(100),
    email: z.string().trim().email('อีเมลไม่ถูกต้อง').max(255),
    subject: z
        .string({ message: 'กรุณาเลือกหัวข้อ' })
        .refine((value) => !/[\r\n]/.test(value), 'หัวข้อไม่ถูกต้อง')
        .pipe(z.enum(CONTACT_TOPICS, { message: 'กรุณาเลือกหัวข้อที่ถูกต้อง' })),
    message: z.string().trim().min(10, 'กรุณากรอกข้อความอย่างน้อย 10 ตัวอักษร').max(5000),
    // Anti-spam fields
    _honey: z.string().max(200).optional(),
    _timestamp: z.number().finite(),
}).strict();

export async function POST(request: Request) {
    try {
        // Rate limiting — 3 submissions per 10 minutes per IP
        const clientIP = getClientIP(request);
        const rateLimit = checkRateLimit(`contact:${getClientThrottleKey(request)}`, {
            maxRequests: 3,
            windowMs: 10 * 60 * 1000, // 10 minutes
        });

        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }

        const body = await request.json().catch(() => null);
        const validation = contactSchema.safeParse(body);

        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
                { status: 400 }
            );
        }

        const { name, email, subject, message, _honey, _timestamp } = validation.data;

        // Anti-spam: Honeypot check
        if (_honey) {
            // Bot filled the hidden field — silently reject
            return NextResponse.json({ success: true });
        }

        // Anti-spam: Time check — reject if submitted in less than 3 seconds
        const elapsed = Date.now() - _timestamp;
        if (elapsed < 3000) {
            // Too fast — likely a bot
            return NextResponse.json({ success: true });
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
