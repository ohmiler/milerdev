import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { authSessions, users } from '@/lib/db/schema';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { hashNewPassword, verifyPassword } from '@/lib/auth/password-storage';
import { z } from 'zod';
import { newPasswordSchema } from '@/lib/auth/password-validation';
import { PasswordSecurityError } from '@/lib/auth/password-errors';
import { auth } from '@/lib/auth';
import { logError } from '@/lib/error-handler';
import { getClientThrottleKey, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import {
    authRateLimitUnavailableResponse,
    consumeAuthRateLimit,
} from '@/lib/auth/rate-limit';

const CHANGE_PASSWORD_ACCOUNT_LIMIT = {
    maxRequests: 10,
    windowMs: 15 * 60_000,
};

const changePasswordSchema = z.object({
    currentPassword: z.string().min(1, 'กรุณากรอกรหัสผ่านปัจจุบัน'),
    newPassword: newPasswordSchema,
});

export async function POST(request: Request) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json(
                { error: 'กรุณาเข้าสู่ระบบ' },
                { status: 401 }
            );
        }

        // Per-IP rate limiting
        const throttleKey = getClientThrottleKey(request);
        const ipRateLimit = await consumeAuthRateLimit({
            namespace: 'change-pw',
            identifier: throttleKey,
            ...rateLimits.auth,
        }).catch(() => null);

        if (!ipRateLimit) {
            return authRateLimitUnavailableResponse();
        }

        if (!ipRateLimit.success) {
            return rateLimitResponse(ipRateLimit.resetTime);
        }

        // Per-account rate limiting
        const accountRateLimit = await consumeAuthRateLimit({
            namespace: 'change-pw-account',
            identifier: session.user.id,
            ...CHANGE_PASSWORD_ACCOUNT_LIMIT,
        }).catch(() => null);

        if (!accountRateLimit) {
            return authRateLimitUnavailableResponse();
        }

        if (!accountRateLimit.success) {
            return rateLimitResponse(accountRateLimit.resetTime);
        }

        const body = await request.json().catch(() => null);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return NextResponse.json(
                { error: 'ข้อมูลคำขอไม่ถูกต้อง' },
                { status: 400 }
            );
        }

        const validation = changePasswordSchema.safeParse(body);

        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.issues[0].message },
                { status: 400 }
            );
        }

        const { currentPassword, newPassword } = validation.data;

        // Get user from DB
        const [user] = await db
            .select({
                id: users.id,
                passwordHash: users.passwordHash,
                deactivatedAt: users.deactivatedAt,
            })
            .from(users)
            .where(eq(users.id, session.user.id))
            .limit(1);

        if (!user) {
            return NextResponse.json(
                { error: 'ไม่พบบัญชีผู้ใช้' },
                { status: 404 }
            );
        }

        if (user.deactivatedAt) {
            return NextResponse.json(
                { error: 'บัญชีมีการเปลี่ยนแปลง กรุณาเข้าสู่ระบบแล้วลองใหม่' },
                { status: 409 }
            );
        }

        // Check if user has a password (OAuth users may not)
        if (!user.passwordHash) {
            return NextResponse.json(
                { error: 'บัญชีนี้ใช้การเข้าสู่ระบบผ่าน Google ไม่สามารถเปลี่ยนรหัสผ่านได้' },
                { status: 400 }
            );
        }

        // Reject identical inputs before touching the stored hash so callers cannot
        // probe currentPassword non-destructively via same-password rejection.
        if (currentPassword === newPassword) {
            return NextResponse.json(
                { error: 'รหัสผ่านใหม่ต้องไม่เหมือนรหัสผ่านเดิม' },
                { status: 400 }
            );
        }

        // Screen and hash newPassword (policy, blocklist, HIBP) before verifying
        // currentPassword so HIBP/blocklist rejection cannot act as a non-destructive
        // current-password oracle.
        const newHash = await hashNewPassword(newPassword);

        // Verify current password
        const isValid = await verifyPassword(currentPassword, user.passwordHash);
        if (!isValid) {
            return NextResponse.json(
                { error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' },
                { status: 400 }
            );
        }

        // Prevent using an equivalent password (e.g. legacy bcrypt >72 bytes or Unicode form)
        const isSame = await verifyPassword(newPassword, user.passwordHash);
        if (isSame) {
            return NextResponse.json(
                { error: 'รหัสผ่านใหม่ต้องไม่เหมือนรหัสผ่านเดิม' },
                { status: 400 }
            );
        }

        const [updateResult] = await db.batch([
            db
                .update(users)
                .set({
                    passwordHash: newHash,
                    resetToken: null,
                    resetExpires: null,
                    sessionVersion: sql`${users.sessionVersion} + 1`,
                    updatedAt: new Date(),
                })
                .where(and(
                    eq(users.id, session.user.id),
                    eq(users.passwordHash, user.passwordHash),
                    isNull(users.deactivatedAt),
                )),
            db
                .delete(authSessions)
                .where(eq(authSessions.userId, session.user.id)),
        ]);

        if (getAffectedRows(updateResult) !== 1) {
            return NextResponse.json(
                { error: 'บัญชีมีการเปลี่ยนแปลง กรุณาเข้าสู่ระบบแล้วลองใหม่' },
                { status: 409 }
            );
        }

        return NextResponse.json({ message: 'เปลี่ยนรหัสผ่านสำเร็จ' });
    } catch (error) {
        if (error instanceof PasswordSecurityError) return NextResponse.json({ error: error.message }, { status: error.status });
        logError(error, { action: 'auth.change_password.handler_failed' });
        return NextResponse.json(
            { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
            { status: 500 }
        );
    }
}

