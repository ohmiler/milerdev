import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { courses, courseSections, lessons } from '@/lib/db/schema';
import { asc, count, eq } from 'drizzle-orm';
import { logAudit } from '@/lib/auditLog';
import { revalidateCoursePagesById } from '@/lib/courses/revalidate';
import { recalculateCourseEnrollments } from '@/lib/learning/progress';
import { sanitizeRichContent } from '@/lib/security/sanitize';
import { normalizePreviewVideoUrl } from '@/lib/video/preview-url';
import { logError } from '@/lib/error-handler';

interface RouteParams {
  params: Promise<{ lessonId: string }>;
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

const updateLessonSchema = z.object({
  title: z
    .string({ message: 'กรุณาระบุชื่อบทเรียน' })
    .trim()
    .min(1, 'กรุณาระบุชื่อบทเรียน')
    .max(255, 'ชื่อบทเรียนต้องไม่เกิน 255 ตัวอักษร')
    .optional(),
  content: z.string().max(100_000, 'เนื้อหาบทเรียนต้องไม่เกิน 100,000 ตัวอักษร').nullish(),
  videoUrl: lessonVideoUrlSchema,
  videoDuration: videoDurationSchema,
  orderIndex: z.number().int().min(0).optional(),
  isFreePreview: z.boolean().optional(),
});

// GET /api/admin/lessons/[lessonId] - Get single lesson
export async function GET(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { lessonId } = await params;

    const [lesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);

    if (!lesson) {
      return NextResponse.json({ error: 'ไม่พบบทเรียน' }, { status: 404 });
    }

    // order_index is a gapped sort key (100, 200, …), not a position. Count the lesson's place
    // in the same order learners see: order_index, then id.
    const [courseOrder, sectionRows] = await Promise.all([
      db
        .select({ id: lessons.id })
        .from(lessons)
        .where(eq(lessons.courseId, lesson.courseId))
        .orderBy(asc(lessons.orderIndex), asc(lessons.id)),
      lesson.sectionId
        ? db
          .select({ title: courseSections.title })
          .from(courseSections)
          .where(eq(courseSections.id, lesson.sectionId))
          .limit(1)
        : Promise.resolve([]),
    ]);
    const index = courseOrder.findIndex((row) => row.id === lesson.id);

    return NextResponse.json({
      lesson,
      position: index >= 0 ? index + 1 : null,
      lessonCount: courseOrder.length,
      sectionTitle: sectionRows[0]?.title ?? null,
    });
  } catch (error) {
    logError(error, { action: 'admin.lessons.lesson_id.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}

// PUT /api/admin/lessons/[lessonId] - Update lesson
export async function PUT(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { lessonId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = updateLessonSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
        { status: 400 }
      );
    }

    const { title, content, videoUrl, videoDuration, orderIndex, isFreePreview } = parsed.data;

    // Check if lesson exists
    const [existingLesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);

    if (!existingLesson) {
      return NextResponse.json({ error: 'ไม่พบบทเรียน' }, { status: 404 });
    }

    const safeContent = content !== undefined
      ? (typeof content === 'string' ? sanitizeRichContent(content) : null)
      : existingLesson.content;

    // Update lesson
    await db
      .update(lessons)
      .set({
        title: title !== undefined ? title : existingLesson.title,
        content: safeContent,
        videoUrl: videoUrl !== undefined ? (videoUrl || null) : existingLesson.videoUrl,
        videoDuration: videoDuration !== undefined ? videoDuration : existingLesson.videoDuration,
        orderIndex: orderIndex !== undefined ? orderIndex : existingLesson.orderIndex,
        isFreePreview: isFreePreview !== undefined ? isFreePreview : existingLesson.isFreePreview,
      })
      .where(eq(lessons.id, lessonId));

    await logAudit({ userId: session.user.id, action: 'update', entityType: 'lesson', entityId: lessonId, newValue: title || existingLesson.title });
    await revalidateCoursePagesById(existingLesson.courseId);

    return NextResponse.json({ message: 'อัพเดทบทเรียนสำเร็จ' });
  } catch (error) {
    logError(error, { action: 'admin.lessons.lesson_id.update_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}

// DELETE /api/admin/lessons/[lessonId] - Delete lesson
export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { lessonId } = await params;

    const outcome = await db.transaction(async (tx) => {
      const [existingLesson] = await tx
        .select({
          id: lessons.id,
          courseId: lessons.courseId,
          title: lessons.title,
        })
        .from(lessons)
        .where(eq(lessons.id, lessonId))
        .limit(1)
        .for('update');

      if (!existingLesson) {
        return { kind: 'not_found' as const };
      }

      const [course] = await tx
        .select({ id: courses.id, status: courses.status })
        .from(courses)
        .where(eq(courses.id, existingLesson.courseId))
        .limit(1)
        .for('update');

      const [lessonCountRow] = await tx
        .select({ lessonCount: count() })
        .from(lessons)
        .where(eq(lessons.courseId, existingLesson.courseId));

      if (course?.status === 'published' && Number(lessonCountRow?.lessonCount ?? 0) <= 1) {
        return { kind: 'last_lesson_published' as const };
      }

      await tx.delete(lessons).where(eq(lessons.id, lessonId));
      await recalculateCourseEnrollments(tx, existingLesson.courseId, {
        markCompletedWhenFull: true,
      });

      return { kind: 'deleted' as const, lesson: existingLesson };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json({ error: 'ไม่พบบทเรียน' }, { status: 404 });
    }
    if (outcome.kind === 'last_lesson_published') {
      return NextResponse.json(
        {
          error: 'ไม่สามารถลบบทเรียนสุดท้ายของคอร์สที่เผยแพร่อยู่ได้',
          code: 'LAST_LESSON_PUBLISHED_COURSE',
        },
        { status: 409 },
      );
    }

    await logAudit({
      userId: session.user.id,
      action: 'delete',
      entityType: 'lesson',
      entityId: lessonId,
      oldValue: outcome.lesson.title,
    });
    await revalidateCoursePagesById(outcome.lesson.courseId);

    return NextResponse.json({ message: 'ลบบทเรียนสำเร็จ' });
  } catch (error) {
    logError(error, { action: 'admin.lessons.lesson_id.delete_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}

