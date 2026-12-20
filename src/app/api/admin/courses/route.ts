import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { courses, courseTags } from '@/lib/db/schema';
import { createId } from '@paralleldrive/cuid2';
import { desc, eq } from 'drizzle-orm';
import { logAudit } from '@/lib/auditLog';
import { revalidateCoursePages } from '@/lib/courses/revalidate';
import { sanitizeRichContent } from '@/lib/security/sanitize';
import { createCourseSchema, validateBody } from '@/lib/validations/admin';
import { logError } from '@/lib/error-handler';

// GET /api/admin/courses - List all courses
export async function GET() {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const allCourses = await db
      .select({ id: courses.id, title: courses.title, slug: courses.slug, status: courses.status, price: courses.price })
      .from(courses)
      .orderBy(desc(courses.createdAt));

    return NextResponse.json({ courses: allCourses });
  } catch (error) {
    logError(error, { action: 'admin.courses.fetch_failed' });
    return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
  }
}

// POST /api/admin/courses - Create new course
export async function POST(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const body = await request.json().catch(() => null);
    const validation = validateBody(createCourseSchema, body);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const { title, description, price, status, thumbnailUrl, slug: customSlug, tagIds } = validation.data;
    const safeDescription = typeof description === 'string' && description.trim()
      ? sanitizeRichContent(description)
      : null;

    // Use custom slug or generate from title
    const slug = (customSlug || title)
      .toLowerCase()
      .replace(/[^a-z0-9ก-๙\s-]+/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 100);

    const finalSlug = slug || createId();

    // Check for duplicate slug
    const existingCourse = await db.select({ id: courses.id }).from(courses).where(eq(courses.slug, finalSlug)).limit(1);
    if (existingCourse.length > 0) {
      return NextResponse.json({ error: `Slug "${finalSlug}" ถูกใช้แล้ว กรุณาเปลี่ยน Slug` }, { status: 400 });
    }

    const courseId = createId();
    const now = new Date();
    const uniqueTagIds = Array.isArray(tagIds) ? [...new Set<string>(tagIds)] : [];

    // 3 bound columns per row (id, course_id, tag_id) -> 30 rows = 90 params (< D1 100-param cap).
    const COURSE_TAG_CHUNK_SIZE = 30;
    const insertCourseStmt = db.insert(courses).values({
      id: courseId,
      title,
      slug: finalSlug,
      description: safeDescription,
      price: price ?? '0.00',
      status: status || 'draft',
      thumbnailUrl: thumbnailUrl || null,
      instructorId: session.user.id,
      createdAt: now,
      updatedAt: now,
    });

    if (uniqueTagIds.length === 0) {
      await insertCourseStmt;
    } else {
      const tagStatements = [];
      for (let i = 0; i < uniqueTagIds.length; i += COURSE_TAG_CHUNK_SIZE) {
        const chunk = uniqueTagIds.slice(i, i + COURSE_TAG_CHUNK_SIZE);
        tagStatements.push(
          db.insert(courseTags).values(
            chunk.map((tagId) => ({
              id: createId(),
              courseId,
              tagId,
            })),
          ),
        );
      }
      await db.batch([insertCourseStmt, ...tagStatements]);
    }

    await logAudit({ userId: session.user.id, action: 'create', entityType: 'course', entityId: courseId, newValue: title });
    revalidateCoursePages(finalSlug);

    return NextResponse.json(
      { message: 'สร้างคอร์สสำเร็จ', courseId },
      { status: 201 }
    );
  } catch (error) {
    logError(error, { action: 'admin.courses.create_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}

