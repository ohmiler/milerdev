import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { logError } from '@/lib/error-handler';
import { getProfileNameError } from '@/lib/users/profile-policy';
import { rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';

const updateProfileSchema = z.object({
    name: z.string().trim().superRefine((name, context) => {
        const error = getProfileNameError(name);
        if (error) context.addIssue({ code: 'custom', message: error });
    }),
}).strict();

// PUT /api/profile - Update user profile
export async function PUT(request: Request) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const rateLimit = await consumeAuthRateLimit({
            namespace: 'profile',
            identifier: session.user.id,
            ...rateLimits.api,
        }).catch(() => null);
        if (!rateLimit) {
            return authRateLimitUnavailableResponse();
        }
        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }

        const body = await request.json().catch(() => null);
        const validation = updateProfileSchema.safeParse(body);

        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.issues[0].message },
                { status: 400 }
            );
        }

        const { name } = validation.data;

        await db
            .update(users)
            .set({
                name,
                updatedAt: new Date(),
            })
            .where(eq(users.id, session.user.id));

        return NextResponse.json({ message: 'อัปเดตโปรไฟล์สำเร็จ', user: { name } });
    } catch (error) {
        logError(error, { action: 'profile.update_failed' });
        return NextResponse.json(
            { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
            { status: 500 }
        );
    }
}

// GET /api/profile - Get user profile
export async function GET() {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const [user] = await db
            .select({
                id: users.id,
                name: users.name,
                email: users.email,
                avatarUrl: users.avatarUrl,
                role: users.role,
                createdAt: users.createdAt,
            })
            .from(users)
            .where(eq(users.id, session.user.id))
            .limit(1);

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        return NextResponse.json({ user }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) {
        logError(error, { action: 'profile.fetch_failed' });
        return NextResponse.json(
            { error: 'เกิดข้อผิดพลาด' },
            { status: 500 }
        );
    }
}

