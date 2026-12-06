import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { tags, courseTags } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { logAudit } from '@/lib/auditLog';
import { revalidateTagPages } from '@/lib/content/revalidate';
import { createTagSchema } from '@/lib/validations/admin';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// PUT /api/admin/tags/[id] - Update tag
export async function PUT(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { id } = await params;
    const body = await request.json().catch(() => null);
    const parsed = createTagSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
        { status: 400 }
      );
    }

    const { name } = parsed.data;

    // Generate new slug
    const slug = name
      .toLowerCase()
      .replace(/[^\u0E00-\u0E7Fa-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    if (!slug) {
      return NextResponse.json({ error: 'ชื่อแท็กต้องมีตัวอักษรหรือตัวเลขอย่างน้อย 1 ตัว' }, { status: 400 });
    }

    // Check if tag exists
    const [existingTag] = await db
      .select()
      .from(tags)
      .where(eq(tags.id, id))
      .limit(1);

    if (!existingTag) {
      return NextResponse.json({ error: 'ไม่พบแท็ก' }, { status: 404 });
    }

    // Update tag
    await db
      .update(tags)
      .set({ name, slug })
      .where(eq(tags.id, id));

    await logAudit({ userId: session.user.id, action: 'update', entityType: 'tag', entityId: id, oldValue: existingTag.name, newValue: name });
    revalidateTagPages();

    return NextResponse.json({ message: 'อัพเดทแท็กสำเร็จ' });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.tags.id.update_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาดในการอัพเดทแท็ก' },
      { status: 500 }
    );
  }
}

// DELETE /api/admin/tags/[id] - Delete tag
export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { id } = await params;

    // Check if tag exists
    const [existingTag] = await db
      .select()
      .from(tags)
      .where(eq(tags.id, id))
      .limit(1);

    if (!existingTag) {
      return NextResponse.json({ error: 'ไม่พบแท็ก' }, { status: 404 });
    }

    // Delete course_tags relations first (cascade should handle this, but just in case)
    await db.delete(courseTags).where(eq(courseTags.tagId, id));

    // Delete tag
    await db.delete(tags).where(eq(tags.id, id));

    await logAudit({ userId: session.user.id, action: 'delete', entityType: 'tag', entityId: id, oldValue: existingTag.name });
    revalidateTagPages();

    return NextResponse.json({ message: 'ลบแท็กสำเร็จ' });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.tags.id.delete_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาดในการลบแท็ก' },
      { status: 500 }
    );
  }
}
