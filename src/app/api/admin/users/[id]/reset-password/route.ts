import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { authSessions, users } from '@/lib/db/schema';
import { and, eq, ne, sql } from 'drizzle-orm';
import { hashNewPassword } from '@/lib/auth/password-storage';
import { newPasswordSchema } from '@/lib/auth/password-validation';
import { PasswordSecurityError } from '@/lib/auth/password-errors';
import { z } from 'zod';
import { logAudit } from '@/lib/auditLog';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/admin/users/[id]/reset-password - Admin resets user password
export async function POST(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { id } = await params;
    if (id === session.user.id) {
      return NextResponse.json(
        {
          error: 'ไม่สามารถรีเซ็ตรหัสผ่านบัญชีตัวเองจากหน้านี้ได้ กรุณาใช้หน้าเปลี่ยนรหัสผ่านในโปรไฟล์',
          code: 'SELF_ACTION',
        },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => null);
    const validation = z.object({ newPassword: newPasswordSchema }).safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error.issues[0]?.message || 'รหัสผ่านใหม่ไม่ถูกต้อง' },
        { status: 400 },
      );
    }
    const { newPassword } = validation.data;

    // Check if user exists
    const [user] = await db
      .select({ id: users.id, role: users.role, deactivatedAt: users.deactivatedAt })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: 'ไม่พบผู้ใช้' }, { status: 404 });
    }

    if (user.role === 'admin') {
      return NextResponse.json(
        { error: 'ไม่อนุญาตให้รีเซ็ตรหัสผ่านของบัญชีผู้ดูแลระบบอื่นโดยตรง กรุณาให้เจ้าตัวใช้ระบบกู้รหัสผ่านทางอีเมล' },
        { status: 403 },
      );
    }

    // Hash and update password atomically with session revocation
    const hashedPassword = await hashNewPassword(newPassword);
    const [updateResult] = await db.batch([
      db
        .update(users)
        .set({
          passwordHash: hashedPassword,
          resetToken: null,
          resetExpires: null,
          sessionVersion: sql`${users.sessionVersion} + 1`,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, id), ne(users.role, 'admin'))),
      db
        .delete(authSessions)
        .where(and(
          eq(authSessions.userId, id),
          sql`EXISTS (SELECT 1 FROM users WHERE id = ${id} AND role != 'admin')`,
        )),
    ]);

    if (getAffectedRows(updateResult) !== 1) {
      return NextResponse.json(
        { error: 'สถานะผู้ใช้มีการเปลี่ยนแปลง กรุณาลองใหม่' },
        { status: 409 }
      );
    }

    await logAudit({
      userId: session.user.id,
      action: 'update',
      entityType: 'user',
      entityId: id,
      newValue: 'Admin reset password; sessions revoked',
    });

    return NextResponse.json({ message: 'เปลี่ยนรหัสผ่านสำเร็จ' });
  } catch (error) {
    if (error instanceof PasswordSecurityError) return NextResponse.json({ error: error.message }, { status: error.status });
    logError(new Error('Password reset failed'), { action: 'admin.users.id.reset_password.handler_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}
