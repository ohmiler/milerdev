import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { reviews } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { logAudit } from '@/lib/auditLog';
import { revalidateCoursePagesById } from '@/lib/courses/revalidate';
import { stripHtml } from '@/lib/security/sanitize';

type RouteParams = { params: Promise<{ id: string }> };

const updateAdminReviewSchema = z.object({
  isHidden: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  comment: z.string().trim().max(2000, 'ความคิดเห็นต้องไม่เกิน 2,000 ตัวอักษร').nullable().optional(),
  rating: z
    .number({ message: 'คะแนนต้องเป็นตัวเลขจำนวนเต็ม 1-5' })
    .int('คะแนนต้องเป็นตัวเลขจำนวนเต็ม 1-5')
    .min(1, 'คะแนนต้องอยู่ระหว่าง 1-5')
    .max(5, 'คะแนนต้องอยู่ระหว่าง 1-5')
    .optional(),
  displayName: z.string().trim().max(100, 'ชื่อผู้แสดงต้องไม่เกิน 100 ตัวอักษร').nullable().optional(),
}).strict().refine(
  (data) =>
    data.isHidden !== undefined ||
    data.isVerified !== undefined ||
    data.comment !== undefined ||
    data.rating !== undefined ||
    data.displayName !== undefined,
  'กรุณาระบุข้อมูลที่ต้องการแก้ไข',
);

// PUT /api/admin/reviews/[id] - Update review (toggle hidden, edit)
export async function PUT(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { id } = await params;
    const body = await request.json().catch(() => null);
    const parsed = updateAdminReviewSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
        { status: 400 },
      );
    }

    const [existing] = await db
      .select()
      .from(reviews)
      .where(eq(reviews.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'ไม่พบรีวิว' }, { status: 404 });
    }

    const { isHidden, isVerified, comment, rating, displayName } = parsed.data;
    const updateData: Record<string, unknown> = { updatedAt: new Date() };

    if (isHidden !== undefined) updateData.isHidden = isHidden;
    if (isVerified !== undefined) updateData.isVerified = isVerified;
    if (comment !== undefined) {
      updateData.comment = comment === null ? null : (stripHtml(comment).trim() || null);
    }
    if (rating !== undefined) updateData.rating = rating;
    if (displayName !== undefined) {
      updateData.displayName = displayName === null ? null : (displayName || null);
    }

    await db.update(reviews).set(updateData).where(eq(reviews.id, id));

    await logAudit({ userId: session.user.id, action: 'update', entityType: 'review', entityId: id });
    await revalidateCoursePagesById(existing.courseId);

    return NextResponse.json({ message: 'อัปเดตรีวิวสำเร็จ' });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.reviews.id.update_failed' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/admin/reviews/[id] - Delete review
export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { id } = await params;

    const [existing] = await db
      .select()
      .from(reviews)
      .where(eq(reviews.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'ไม่พบรีวิว' }, { status: 404 });
    }

    await db.delete(reviews).where(eq(reviews.id, id));

    await logAudit({ userId: session.user.id, action: 'delete', entityType: 'review', entityId: id });
    await revalidateCoursePagesById(existing.courseId);

    return NextResponse.json({ message: 'ลบรีวิวสำเร็จ' });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.reviews.id.delete_failed' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
