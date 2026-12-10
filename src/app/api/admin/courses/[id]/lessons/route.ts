import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { courseSections, lessons, lessonTeachingGuides } from '@/lib/db/schema';
import { eq, asc } from 'drizzle-orm';
import { createId } from '@paralleldrive/cuid2';
import { logAudit } from '@/lib/auditLog';
import { createLessonInSection } from '@/lib/courses/course-structure-store';
import { revalidateCoursePagesById } from '@/lib/courses/revalidate';
import { recalculateCourseEnrollments } from '@/lib/learning/progress';
import { sanitizeRichContent } from '@/lib/security/sanitize';
import { normalizePreviewVideoUrl } from '@/lib/video/preview-url';
import { logError } from '@/lib/error-handler';

interface RouteParams {
  params: Promise<{ id: string }>;
}

const videoDurationSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null || val === '') return undefined;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') return undefined;
      if (!/^\d+$/.test(trimmed)) return Number.NaN;
      return Number(trimmed);
    }
    return val;
  },
  z
    .number({ message: 'ระยะเวลาวิดีโอต้องเป็นตัวเลขจำนวนเต็มไม่ติดลบ' })
    .int('ระยะเวลาวิดีโอต้องเป็นตัวเลขจำนวนเต็มไม่ติดลบ')
    .min(0, 'ระยะเวลาวิดีโอต้องเป็นตัวเลขจำนวนเต็มไม่ติดลบ')
    .max(86400 * 7, 'ระยะเวลาวิดีโอไม่ถูกต้อง')
    .optional(),
);

const lessonVideoUrlSchema = z
  .string()
  .trim()
  .max(2048, 'ลิงก์วิดีโอยาวเกิน 2,048 ตัวอักษร')
  .transform((value, ctx) => {
    if (!value) return '';
    const normalized = normalizePreviewVideoUrl(value);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'ลิงก์วิดีโอต้องเป็นลิงก์ของ Bunny.net, YouTube หรือ Vimeo ที่ถูกต้อง',
      });
      return z.NEVER;
    }
    return normalized;
  })
  .nullish();

const createLessonSchema = z.object({
  title: z
    .string({ message: 'กรุณาระบุชื่อบทเรียน' })
    .trim()
    .min(1, 'กรุณาระบุชื่อบทเรียน')
    .max(255, 'ชื่อบทเรียนต้องไม่เกิน 255 ตัวอักษร'),
  content: z.string().max(100_000, 'เนื้อหาบทเรียนต้องไม่เกิน 100,000 ตัวอักษร').nullish(),
  videoUrl: lessonVideoUrlSchema,
  videoDuration: videoDurationSchema,
  orderIndex: z.number().int().min(0).optional(),
  isFreePreview: z.boolean().optional(),
  sectionId: z.string().max(36, 'หมวดไม่ถูกต้อง').nullish(),
});

// GET /api/admin/courses/[id]/lessons - Get all lessons for a course
export async function GET(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { id: courseId } = await params;

    const [courseLessons, sections] = await Promise.all([
      db
        .select({
          id: lessons.id,
          courseId: lessons.courseId,
          sectionId: lessons.sectionId,
          title: lessons.title,
          content: lessons.content,
          videoUrl: lessons.videoUrl,
          videoDuration: lessons.videoDuration,
          orderIndex: lessons.orderIndex,
          isFreePreview: lessons.isFreePreview,
          createdAt: lessons.createdAt,
          productionStatus: lessonTeachingGuides.productionStatus,
        })
        .from(lessons)
        .leftJoin(lessonTeachingGuides, eq(lessons.id, lessonTeachingGuides.lessonId))
        .where(eq(lessons.courseId, courseId))
        .orderBy(asc(lessons.orderIndex), asc(lessons.id)),
      db
        .select({ id: courseSections.id, title: courseSections.title })
        .from(courseSections)
        .where(eq(courseSections.courseId, courseId))
        .orderBy(asc(courseSections.orderIndex), asc(courseSections.id)),
    ]);

    return NextResponse.json({
      lessons: courseLessons.map((lesson) => ({
        ...lesson,
        productionStatus: lesson.productionStatus ?? 'outline',
      })),
      sections,
    });
  } catch (error) {
    logError(error, { action: 'admin.courses.id.lessons.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}

// POST /api/admin/courses/[id]/lessons - Create new lesson
export async function POST(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { id: courseId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = createLessonSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
        { status: 400 }
      );
    }

    const { title, content, videoUrl, videoDuration, orderIndex, isFreePreview, sectionId } = parsed.data;

    const lessonId = createId();
    const safeContent = typeof content === 'string' ? sanitizeRichContent(content) : null;
    const safeDuration = videoDuration ?? 0;

    // The editor sends sectionId (an id or null) only for courses that already have sections.
    if (sectionId !== undefined) {
      const result = await createLessonInSection(courseId, sectionId, {
        id: lessonId,
        title,
        content: safeContent || null,
        videoUrl: videoUrl || null,
        videoDuration: safeDuration,
        isFreePreview: isFreePreview ?? false,
        createdAt: new Date(),
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      await logAudit({ userId: session.user.id, action: 'create', entityType: 'lesson', entityId: lessonId, newValue: title });
      await revalidateCoursePagesById(courseId);
      return NextResponse.json({ message: 'สร้างบทเรียนสำเร็จ', lessonId }, { status: 201 });
    }

    await db.transaction(async (tx) => {
      // Get current max order index
      const existingLessons = await tx
        .select({ orderIndex: lessons.orderIndex })
        .from(lessons)
        .where(eq(lessons.courseId, courseId))
        .orderBy(asc(lessons.orderIndex));

      const maxOrder = existingLessons.length > 0
        ? Math.max(...existingLessons.map(l => l.orderIndex || 0)) + 1
        : 0;

      await tx.insert(lessons).values({
        id: lessonId,
        courseId,
        title,
        content: safeContent || null,
        videoUrl: videoUrl || null,
        videoDuration: safeDuration,
        orderIndex: orderIndex !== undefined ? orderIndex : maxOrder,
        isFreePreview: isFreePreview ?? false,
        createdAt: new Date(),
      });

      await recalculateCourseEnrollments(tx, courseId, {
        markCompletedWhenFull: false,
      });
    });

    await logAudit({ userId: session.user.id, action: 'create', entityType: 'lesson', entityId: lessonId, newValue: title });
    await revalidateCoursePagesById(courseId);

    return NextResponse.json(
      { message: 'สร้างบทเรียนสำเร็จ', lessonId },
      { status: 201 }
    );
  } catch (error) {
    logError(error, { action: 'admin.courses.id.lessons.create_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}

