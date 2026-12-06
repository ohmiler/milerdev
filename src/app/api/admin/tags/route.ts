import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { tags } from '@/lib/db/schema';
import { eq, sql } from 'drizzle-orm';
import { createId } from '@paralleldrive/cuid2';
import { logAudit } from '@/lib/auditLog';
import { revalidateTagPages } from '@/lib/content/revalidate';
import { createTagSchema } from '@/lib/validations/admin';

// GET /api/admin/tags - Get all tags
export async function GET() {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    // Get tags with course count
    const tagList = await db
      .select({
        id: tags.id,
        name: tags.name,
        slug: tags.slug,
        createdAt: tags.createdAt,
        courseCount: sql<number>`(SELECT COUNT(*) FROM course_tags WHERE tag_id = ${tags.id})`,
      })
      .from(tags)
      .orderBy(tags.name);

    return NextResponse.json({ tags: tagList });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.tags.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}

// POST /api/admin/tags - Create new tag
export async function POST(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const body = await request.json().catch(() => null);
    const parsed = createTagSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
        { status: 400 }
      );
    }

    const { name } = parsed.data;

    // Generate slug
    const slug = name
      .toLowerCase()
      .replace(/[^\u0E00-\u0E7Fa-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    if (!slug) {
      return NextResponse.json({ error: 'ชื่อแท็กต้องมีตัวอักษรหรือตัวเลขอย่างน้อย 1 ตัว' }, { status: 400 });
    }

    // Check if tag already exists
    const [existing] = await db
      .select()
      .from(tags)
      .where(eq(tags.slug, slug))
      .limit(1);

    if (existing) {
      return NextResponse.json({ error: 'แท็กนี้มีอยู่แล้ว' }, { status: 400 });
    }

    // Create tag
    const tagId = createId();
    await db.insert(tags).values({
      id: tagId,
      name,
      slug,
    });

    await logAudit({ userId: session.user.id, action: 'create', entityType: 'tag', entityId: tagId, newValue: name });
    revalidateTagPages();

    return NextResponse.json({
      message: 'สร้างแท็กสำเร็จ',
      tag: { id: tagId, name, slug },
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.tags.create_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาดในการสร้างแท็ก' },
      { status: 500 }
    );
  }
}

