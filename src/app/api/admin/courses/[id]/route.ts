import { NextResponse } from 'next/server';
import { getAuditContext, logAudit } from '@/lib/auditLog';
import { requireAdmin } from '@/lib/auth/helpers';
import { normalizeContentList, normalizeSummary } from '@/lib/courses/content';
import { CourseLifecycleError, courseLifecycleService } from '@/lib/courses/lifecycle';
import { revalidateCoursePages } from '@/lib/courses/revalidate';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { activeCourseColumns } from '@/lib/db/projections';
import { courses, courseTags, tags, users } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import { sanitizeRichContent } from '@/lib/security/sanitize';
import { adminCourseLifecycleSchema, updateCourseSchema } from '@/lib/validations/admin';
import { and, asc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { createId } from '@paralleldrive/cuid2';

interface RouteParams {
  params: Promise<{ id: string }>;
}

function lifecycleErrorResponse(error: unknown): NextResponse | null {
  if (!(error instanceof CourseLifecycleError)) return null;
  const messages: Record<CourseLifecycleError['code'], string> = {
    INVALID_TARGET: 'ข้อมูลคอร์สไม่ถูกต้อง',
    ACTOR_FORBIDDEN: 'บัญชีผู้ดูแลไม่มีสิทธิ์ดำเนินการนี้',
    COURSE_NOT_FOUND: 'ไม่พบคอร์ส',
    INVALID_TRANSITION: 'ไม่สามารถเปลี่ยนสถานะคอร์สตามลำดับนี้ได้',
    STATE_CONFLICT: 'สถานะคอร์สมีการเปลี่ยนแปลง กรุณาลองใหม่',
    PUBLISHED_BUNDLE_DEPENDENCY: 'ต้องนำคอร์สออกจาก Bundle ที่เผยแพร่อยู่ก่อน',
  };
  return NextResponse.json({
    error: messages[error.code],
    code: error.code,
    ...(error.blockingBundles.length > 0
      ? { blockingBundles: error.blockingBundles }
      : {}),
  }, { status: error.status });
}

async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// GET /api/admin/courses/[id] - Get single course
export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { id } = await params;

    const [course] = await db
      .select(activeCourseColumns)
      .from(courses)
      .where(eq(courses.id, id))
      .limit(1);

    if (!course) {
      return NextResponse.json({ error: 'ไม่พบคอร์ส' }, { status: 404 });
    }

    // Fetch tags for this course
    const courseTagRows = await db
      .select({
        id: tags.id,
        name: tags.name,
        slug: tags.slug,
      })
      .from(courseTags)
      .innerJoin(tags, eq(courseTags.tagId, tags.id))
      .where(eq(courseTags.courseId, id));

    // Candidates for the public instructor: active instructors and admins,
    // plus whoever is currently assigned so the form can show them.
    const instructorOptions = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(or(
        and(inArray(users.role, ['instructor', 'admin']), isNull(users.deactivatedAt)),
        course.instructorId ? eq(users.id, course.instructorId) : undefined,
      ))
      .orderBy(users.name);

    // Courses a learner could be told to take first: any other course still on sale, plus the
    // current choice so the form can show it.
    const prerequisiteOptions = await db
      .select({ id: courses.id, title: courses.title, status: courses.status })
      .from(courses)
      .where(and(
        ne(courses.id, id),
        or(
          ne(courses.status, 'archived'),
          course.prerequisiteCourseId ? eq(courses.id, course.prerequisiteCourseId) : undefined,
        ),
      ))
      .orderBy(asc(courses.title));

    return NextResponse.json({ course, tags: courseTagRows, instructorOptions, prerequisiteOptions });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.courses.id.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}

// PUT /api/admin/courses/[id] - Update course
export async function PUT(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { id } = await params;
    const parsed = updateCourseSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return NextResponse.json({
        error: parsed.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง',
        code: 'INVALID_REQUEST',
      }, { status: 400 });
    }
    const { title, description, price, thumbnailUrl, slug, tagIds, previewVideoUrl, promoPrice, promoStartsAt, promoEndsAt, instructorId, summary, learningOutcomes, targetAudience, prerequisites, prerequisiteCourseId } = parsed.data;

    // Check if course exists
    const [existingCourse] = await db
      .select(activeCourseColumns)
      .from(courses)
      .where(eq(courses.id, id))
      .limit(1);

    if (!existingCourse) {
      return NextResponse.json({ error: 'ไม่พบคอร์ส' }, { status: 404 });
    }

    const instructorChanged = instructorId !== undefined && instructorId !== existingCourse.instructorId;
    if (instructorChanged && instructorId !== null) {
      const [candidate] = await db
        .select({ role: users.role, deactivatedAt: users.deactivatedAt })
        .from(users)
        .where(eq(users.id, instructorId))
        .limit(1);
      if (
        !candidate
        || candidate.deactivatedAt
        || (candidate.role !== 'instructor' && candidate.role !== 'admin')
      ) {
        return NextResponse.json({
          error: 'ผู้สอนที่เลือกไม่ถูกต้อง',
          code: 'INVALID_INSTRUCTOR',
        }, { status: 400 });
      }
    }

    const prerequisiteChanged = prerequisiteCourseId !== undefined && prerequisiteCourseId !== existingCourse.prerequisiteCourseId;
    if (prerequisiteChanged && prerequisiteCourseId !== null) {
      const [prerequisite] = prerequisiteCourseId === id
        ? []
        : await db
          .select({ status: courses.status })
          .from(courses)
          .where(eq(courses.id, prerequisiteCourseId))
          .limit(1);
      if (!prerequisite || prerequisite.status === 'archived') {
        return NextResponse.json({
          error: 'คอร์สที่ควรเรียนก่อนต้องเป็นคอร์สอื่นที่ยังเปิดอยู่',
          code: 'INVALID_PREREQUISITE',
        }, { status: 400 });
      }
    }

    const safeDescription = description !== undefined
      ? (typeof description === 'string' && description.trim() ? sanitizeRichContent(description) : null)
      : existingCourse.description;

    // Update course and tag bindings atomically in a single D1 batch.
    // Insert each tag in its own statement to avoid D1's 100-bound-parameter ceiling.
    const uniqueTagIds = tagIds !== undefined && Array.isArray(tagIds)
      ? [...new Set(tagIds)]
      : undefined;

    type BatchStatement = Parameters<typeof db.batch>[0][number];
    const batchStatements: [BatchStatement, ...BatchStatement[]] = [
      db
        .update(courses)
        .set({
          title: title || existingCourse.title,
          slug: slug || existingCourse.slug,
          description: safeDescription,
          price: price !== undefined ? price : existingCourse.price,
          thumbnailUrl: thumbnailUrl !== undefined ? thumbnailUrl : existingCourse.thumbnailUrl,
          previewVideoUrl: previewVideoUrl !== undefined ? (previewVideoUrl?.trim() || null) : existingCourse.previewVideoUrl,
          promoPrice: promoPrice !== undefined ? promoPrice : existingCourse.promoPrice,
          promoStartsAt: promoStartsAt !== undefined ? (promoStartsAt ? new Date(promoStartsAt) : null) : existingCourse.promoStartsAt,
          promoEndsAt: promoEndsAt !== undefined ? (promoEndsAt ? new Date(promoEndsAt) : null) : existingCourse.promoEndsAt,
          instructorId: instructorChanged ? instructorId : existingCourse.instructorId,
          summary: summary !== undefined ? normalizeSummary(summary) : existingCourse.summary,
          learningOutcomes: learningOutcomes !== undefined ? normalizeContentList(learningOutcomes) : existingCourse.learningOutcomes,
          targetAudience: targetAudience !== undefined ? normalizeContentList(targetAudience) : existingCourse.targetAudience,
          prerequisites: prerequisites !== undefined ? normalizeContentList(prerequisites) : existingCourse.prerequisites,
          prerequisiteCourseId: prerequisiteChanged ? prerequisiteCourseId : existingCourse.prerequisiteCourseId,
          updatedAt: new Date(),
        })
        .where(eq(courses.id, id)),
      ...(uniqueTagIds !== undefined
        ? [
            db.delete(courseTags).where(and(
              eq(courseTags.courseId, id),
              sql`EXISTS (SELECT 1 FROM ${courses} WHERE ${courses.id} = ${id})`,
            )),
            ...uniqueTagIds.map((tagId: string) =>
              db.insert(courseTags).values({
                id: createId(),
                courseId: id,
                tagId,
              }),
            ),
          ]
        : []),
    ];

    const batchResults = await db.batch(batchStatements);
    if (getAffectedRows(batchResults[0]) === 0) {
      return NextResponse.json({ error: 'ไม่พบคอร์ส' }, { status: 404 });
    }

    await logAudit({ userId: session.user.id, action: 'update', entityType: 'course', entityId: id, newValue: title || existingCourse.title });
    if (instructorChanged) {
      await logAudit({
        userId: session.user.id,
        action: 'update',
        entityType: 'course_instructor',
        entityId: id,
        oldValue: existingCourse.instructorId,
        newValue: instructorId,
      });
    }
    revalidateCoursePages(existingCourse.slug, slug);

    return NextResponse.json({ message: 'อัพเดทคอร์สสำเร็จ' });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.courses.id.update_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}

// PATCH /api/admin/courses/[id] - Explicit lifecycle transition
export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;
    const { id } = await params;
    const parsed = adminCourseLifecycleSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return NextResponse.json({
        error: parsed.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง',
        code: 'INVALID_REQUEST',
      }, { status: 400 });
    }

    const mutation = await courseLifecycleService.transition({
      actorId: session.user.id,
      courseId: id,
      action: parsed.data.action,
      expectedStatus: parsed.data.expectedStatus,
      auditContext: await getAuditContext(),
    });
    revalidateCoursePages(mutation.course.slug);
    return NextResponse.json({ message: 'เปลี่ยนสถานะคอร์สสำเร็จ', ...mutation });
  } catch (error) {
    const lifecycleResponse = lifecycleErrorResponse(error);
    if (lifecycleResponse) return lifecycleResponse;
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.courses.id.patch_failed' });
    return NextResponse.json({ error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' }, { status: 500 });
  }
}

// DELETE /api/admin/courses/[id] - Compatibility path that archives a course
export async function DELETE(_request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;
    const { id } = await params;
    const mutation = await courseLifecycleService.transition({
      actorId: session.user.id,
      courseId: id,
      action: 'archive',
      auditContext: await getAuditContext(),
    });
    revalidateCoursePages(mutation.course.slug);
    return NextResponse.json({ message: 'เก็บคอร์สเข้าคลังสำเร็จ', ...mutation });
  } catch (error) {
    const lifecycleResponse = lifecycleErrorResponse(error);
    if (lifecycleResponse) return lifecycleResponse;
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.courses.id.archive_failed' });
    return NextResponse.json({ error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' }, { status: 500 });
  }
}

