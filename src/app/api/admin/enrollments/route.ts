import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { likeContainsSql } from '@/lib/db/compat';
import { enrollments, users, courses } from '@/lib/db/schema';
import { desc, eq, sql, and, or } from 'drizzle-orm';
import { logAudit } from '@/lib/auditLog';
import { grantCourseAccessByAdmin } from '@/lib/learning/enrollment-access';

const createEnrollmentSchema = z.object({
  userId: z.string().trim().min(1),
  courseId: z.string().trim().min(1),
}).strict();

// GET /api/admin/enrollments - Get all enrollments
export async function GET(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20') || 20));
    const courseId = searchParams.get('courseId');
    const search = searchParams.get('search');
    const offset = (page - 1) * limit;

    // Build conditions
    const conditions = [];
    if (courseId && courseId !== 'all') {
      conditions.push(eq(enrollments.courseId, courseId));
    }
    if (search) {
      conditions.push(
        or(
          likeContainsSql(users.name, search),
          likeContainsSql(users.email, search),
          likeContainsSql(courses.title, search),
        )!
      );
    }

    // Parallelize all independent queries using Promise.all() (async-parallel rule)
    const whereCondition = conditions.length > 0 ? and(...conditions) : undefined;
    
    const [enrollmentList, totalCountResult, statsResult, coursesList] = await Promise.all([
      // Get enrollments with user and course info
      db
        .select({
          id: enrollments.id,
          userId: enrollments.userId,
          courseId: enrollments.courseId,
          enrolledAt: enrollments.enrolledAt,
          progressPercent: enrollments.progressPercent,
          completedAt: enrollments.completedAt,
          revokedAt: enrollments.revokedAt,
          userName: users.name,
          userEmail: users.email,
          courseTitle: courses.title,
          coursePrice: courses.price,
        })
        .from(enrollments)
        .leftJoin(users, eq(enrollments.userId, users.id))
        .leftJoin(courses, eq(enrollments.courseId, courses.id))
        .where(whereCondition)
        .orderBy(desc(enrollments.enrolledAt))
        .limit(limit)
        .offset(offset),
      // Get total count (needs joins for search)
      db
        .select({ count: sql<number>`count(*)` })
        .from(enrollments)
        .leftJoin(users, eq(enrollments.userId, users.id))
        .leftJoin(courses, eq(enrollments.courseId, courses.id))
        .where(whereCondition),
      // Get stats
      db
        .select({
          total: sql<number>`count(*)`,
          completed: sql<number>`sum(case when completed_at is not null then 1 else 0 end)`,
          inProgress: sql<number>`sum(case when completed_at is null and progress_percent > 0 then 1 else 0 end)`,
          notStarted: sql<number>`sum(case when progress_percent = 0 or progress_percent is null then 1 else 0 end)`,
        })
        .from(enrollments),
      // Get all courses for filter dropdown
      db
        .select({ id: courses.id, title: courses.title })
        .from(courses)
        .orderBy(courses.title),
    ]);

    const totalCount = totalCountResult[0]?.count ?? 0;
    const stats = statsResult[0];

    return NextResponse.json({
      enrollments: enrollmentList,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
      stats: {
        total: stats?.total || 0,
        completed: stats?.completed || 0,
        inProgress: stats?.inProgress || 0,
        notStarted: stats?.notStarted || 0,
      },
      courses: coursesList,
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.enrollments.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}

// POST /api/admin/enrollments - Create new enrollment (manual)
export async function POST(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'กรุณาระบุผู้ใช้และคอร์ส' }, { status: 400 });
    }

    const parsed = createEnrollmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'กรุณาระบุผู้ใช้และคอร์ส' }, { status: 400 });
    }

    const { userId, courseId } = parsed.data;

    const [[user], [course]] = await Promise.all([
      db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1),
      db.select({ id: courses.id }).from(courses).where(eq(courses.id, courseId)).limit(1),
    ]);
    if (!user) {
      return NextResponse.json({ error: 'ไม่พบผู้ใช้' }, { status: 404 });
    }
    if (!course) {
      return NextResponse.json({ error: 'ไม่พบคอร์ส' }, { status: 404 });
    }

    // A grant on a revoked enrollment restores it, with the learner's progress.
    const grant = await grantCourseAccessByAdmin(userId, courseId);
    if (grant.status === 'already_active') {
      return NextResponse.json({ error: 'ผู้ใช้ลงทะเบียนคอร์สนี้แล้ว' }, { status: 400 });
    }

    const { enrollmentId } = grant;
    if (grant.status === 'restored') {
      await logAudit({ userId: session.user.id, action: 'update', entityType: 'enrollment', entityId: enrollmentId, newValue: `restored access: user: ${userId}, course: ${courseId}` });
      return NextResponse.json({ message: 'คืนสิทธิ์เรียนสำเร็จ', enrollmentId, restored: true });
    }

    await logAudit({ userId: session.user.id, action: 'create', entityType: 'enrollment', entityId: enrollmentId, newValue: `user: ${userId}, course: ${courseId}` });

    return NextResponse.json(
      { message: 'เพิ่มการลงทะเบียนสำเร็จ', enrollmentId },
      { status: 201 }
    );
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.enrollments.create_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}

