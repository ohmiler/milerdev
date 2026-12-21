import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';

import { logAudit } from '@/lib/auditLog';
import { requireAdmin } from '@/lib/auth/helpers';
import {
  createEmptyTeachingGuide,
  DEFAULT_PRE_RECORD_CHECKLIST,
  type TeachingGuidePayload,
} from '@/lib/courses/teaching-guide';
import { updateTeachingGuideSchema } from '@/lib/courses/teaching-guide-schema';
import { db } from '@/lib/db';
import { lessons, lessonTeachingGuides } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';

interface RouteParams {
  params: Promise<{ lessonId: string }>;
}

function serializeGuide(
  lessonId: string,
  row: typeof lessonTeachingGuides.$inferSelect | undefined,
): TeachingGuidePayload {
  if (!row) {
    return createEmptyTeachingGuide(lessonId);
  }
  return {
    lessonId: row.lessonId,
    productionStatus: row.productionStatus,
    targetDurationMinutes: row.targetDurationMinutes ?? null,
    gitBranch: row.gitBranch ?? '',
    hook: row.hook ?? '',
    scriptSteps: Array.isArray(row.scriptSteps) ? row.scriptSteps : [],
    preRecordChecklist:
      Array.isArray(row.preRecordChecklist) && row.preRecordChecklist.length > 0
        ? row.preRecordChecklist
        : [...DEFAULT_PRE_RECORD_CHECKLIST],
    recordingMarkers: Array.isArray(row.recordingMarkers) ? row.recordingMarkers : [],
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

// GET /api/admin/lessons/[lessonId]/teaching-guide - Instructor-only script and recording guide
export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { lessonId } = await params;

    const [lesson] = await db
      .select({
        id: lessons.id,
        title: lessons.title,
        courseId: lessons.courseId,
        videoUrl: lessons.videoUrl,
        videoDuration: lessons.videoDuration,
      })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);

    if (!lesson) {
      return NextResponse.json({ error: 'ไม่พบบทเรียน' }, { status: 404 });
    }

    const [[guideRow], courseLessons] = await Promise.all([
      db
        .select()
        .from(lessonTeachingGuides)
        .where(eq(lessonTeachingGuides.lessonId, lessonId))
        .limit(1),
      db
        .select({ id: lessons.id, title: lessons.title })
        .from(lessons)
        .where(eq(lessons.courseId, lesson.courseId))
        .orderBy(asc(lessons.orderIndex), asc(lessons.id)),
    ]);

    const currentIdx = courseLessons.findIndex((item) => item.id === lesson.id);
    const navigation = {
      position: currentIdx >= 0 ? currentIdx + 1 : null,
      total: courseLessons.length,
      prevLesson: currentIdx > 0 ? courseLessons[currentIdx - 1] : null,
      nextLesson:
        currentIdx >= 0 && currentIdx < courseLessons.length - 1
          ? courseLessons[currentIdx + 1]
          : null,
    };

    return NextResponse.json({
      lesson,
      guide: serializeGuide(lessonId, guideRow),
      exists: Boolean(guideRow),
      navigation,
    });
  } catch (error) {
    logError(error, { action: 'admin.lessons.teaching_guide.fetch_failed' });
    return NextResponse.json({ error: 'โหลดข้อมูลเตรียมสอนไม่สำเร็จ' }, { status: 500 });
  }
}

// PUT /api/admin/lessons/[lessonId]/teaching-guide - Create or update instructor teaching guide
export async function PUT(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { lessonId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = updateTeachingGuideSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'ข้อมูลเตรียมสอนไม่ถูกต้อง' },
        { status: 400 },
      );
    }

    const [lesson] = await db
      .select({ id: lessons.id, title: lessons.title })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);

    if (!lesson) {
      return NextResponse.json({ error: 'ไม่พบบทเรียน' }, { status: 404 });
    }

    const data = parsed.data;
    const now = new Date();

    await db
      .insert(lessonTeachingGuides)
      .values({
        lessonId,
        productionStatus: data.productionStatus,
        targetDurationMinutes: data.targetDurationMinutes ?? null,
        gitBranch: data.gitBranch?.trim() || null,
        hook: data.hook?.trim() || null,
        scriptSteps: data.scriptSteps,
        preRecordChecklist: data.preRecordChecklist,
        recordingMarkers: data.recordingMarkers,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: lessonTeachingGuides.lessonId,
        set: {
          productionStatus: data.productionStatus,
          targetDurationMinutes: data.targetDurationMinutes ?? null,
          gitBranch: data.gitBranch?.trim() || null,
          hook: data.hook?.trim() || null,
          scriptSteps: data.scriptSteps,
          preRecordChecklist: data.preRecordChecklist,
          recordingMarkers: data.recordingMarkers,
          updatedAt: now,
        },
      });

    await logAudit({
      userId: session.user.id,
      action: 'update',
      entityType: 'lesson_teaching_guide',
      entityId: lessonId,
      newValue: JSON.stringify({
        lessonTitle: lesson.title,
        productionStatus: data.productionStatus,
        stepCount: data.scriptSteps.length,
        markerCount: data.recordingMarkers.length,
      }),
    });

    const [saved] = await db
      .select()
      .from(lessonTeachingGuides)
      .where(eq(lessonTeachingGuides.lessonId, lessonId))
      .limit(1);

    return NextResponse.json({
      guide: serializeGuide(lessonId, saved),
    });
  } catch (error) {
    logError(error, { action: 'admin.lessons.teaching_guide.update_failed' });
    return NextResponse.json({ error: 'บันทึกข้อมูลเตรียมสอนไม่สำเร็จ' }, { status: 500 });
  }
}
