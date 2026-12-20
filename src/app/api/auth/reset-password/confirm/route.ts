import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { authSessions, users } from '@/lib/db/schema';
import { eq, and, gt, isNull, sql } from 'drizzle-orm';
import { hashNewPassword } from '@/lib/auth/password-storage';
import { z } from 'zod';
import { getClientThrottleKey, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import {
    authRateLimitUnavailableResponse,
    consumeAuthRateLimit,
} from '@/lib/auth/rate-limit';
import { createHash } from 'crypto';
import { logError } from '@/lib/error-handler';
import { newPasswordSchema } from '@/lib/auth/password-validation';
import { PasswordSecurityError } from '@/lib/auth/password-errors';

const confirmResetSchema = z.object({
    token: z.string().regex(/^[a-f0-9]{64}$/, 'Token ไม่ถูกต้อง'),
    newPassword: newPasswordSchema,
});

function invalidResetLinkResponse() {
    return NextResponse.json(
        {
            kind: 'invalid_or_expired_link',
            error: 'ลิงก์รีเซ็ตรหัสผ่านไม่ถูกต้องหรือหมดอายุแล้ว',
        },
        { status: 400 }
    );
}

export async function POST(request: Request) {
    try {
        // Rate limiting
        const throttleKey = getClientThrottleKey(request);
        const rateLimit = await consumeAuthRateLimit({
            namespace: 'reset-confirm',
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
        const validation = confirmResetSchema.safeParse(body);

        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
                { status: 400 }
            );
        }

        const { token, newPassword } = validation.data;

        // Hash the incoming token to compare against stored hash
        const tokenHash = createHash('sha256').update(token).digest('hex');

        // Find user with valid (non-expired) reset token
        const [user] = await db
            .select()
            .from(users)
            .where(
                and(
                    eq(users.resetToken, tokenHash),
                    gt(users.resetExpires, new Date()),
                    isNull(users.deactivatedAt)
                )
            )
            .limit(1);

        if (!user || user.deactivatedAt !== null) {
            return invalidResetLinkResponse();
        }

        // Hash new password and clear reset token
        const passwordHash = await hashNewPassword(newPassword);
        const now = new Date();
        const nowMs = now.getTime();

        const [updateResult] = await db.batch([
            db
                .update(users)
                .set({
                    passwordHash,
                    resetToken: null,
                    resetExpires: null,
                    sessionVersion: sql`${users.sessionVersion} + 1`,
                    updatedAt: now,
                })
                .where(and(
                    eq(users.id, user.id),
                    eq(users.resetToken, tokenHash),
                    gt(users.resetExpires, now),
                    isNull(users.deactivatedAt)
                )),
            db
                .delete(authSessions)
                .where(and(
                    eq(authSessions.userId, user.id),
                    sql`EXISTS (
                        SELECT 1 FROM ${users}
                        WHERE ${users.id} = ${user.id}
                          AND ${users.passwordHash} = ${passwordHash}
                          AND ${users.resetToken} IS NULL
                          AND ${users.deactivatedAt} IS NULL
                          AND ${users.updatedAt} = ${nowMs}
                    )`,
                )),
        ]);

        if (getAffectedRows(updateResult) !== 1) {
            return invalidResetLinkResponse();
        }

        return NextResponse.json({
            message: 'ตั้งรหัสผ่านใหม่สำเร็จ',
        });
    } catch (error) {
        if (error instanceof PasswordSecurityError) return NextResponse.json({ error: error.message }, { status: error.status });
        logError(error, { action: 'auth.reset_password.confirm_failed' });
        return NextResponse.json(
            { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
            { status: 500 }
        );
    }
}

