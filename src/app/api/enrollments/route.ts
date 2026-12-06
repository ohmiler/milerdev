import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { activeCourseColumns } from '@/lib/db/projections';
import { enrollments, courses, lessons } from '@/lib/db/schema';
import { eq, and, count, desc, isNull } from 'drizzle-orm';
import { sendEnrollmentEmail } from '@/lib/notifications/email';
import { checkRateLimit, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import { fulfillFreeEnrollment } from '@/lib/commerce/free-enrollment-fulfillment';
import { COURSE_NOT_READY, requireCourseHasLessons } from '@/lib/courses/availability';
import { logError, logEvent } from '@/lib/error-handler';
import { runAfterResponse } from '@/lib/runtime/background-task';
import { ACCESS_WITHDRAWN_MESSAGE } from '@/lib/learning/enrollment-access';

// GET /api/enrollments - Get user's enrollments
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get user enrollments with course details in a single query (eliminates N+1 problem)
    const userEnrollments = await db
      .select({
        enrollment: enrollments,
        course: activeCourseColumns,
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(and(eq(enrollments.userId, session.user.id), isNull(enrollments.revokedAt)))
      .orderBy(desc(enrollments.enrolledAt));

    // Format result
    const result = userEnrollments.map(({ enrollment, course }) => ({
      ...enrollment,
      course,
    }));

    return NextResponse.json({ enrollments: result });
  } catch (error) {
    logError(error, { action: 'enrollments.fetch_failed' });
    return NextResponse.json(
      { error: 'Failed to fetch enrollments' },
      { status: 500 }
    );
  }
}

// POST /api/enrollments - Enroll in a course
export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 });
    }

    // Rate limiting
    const rateLimit = checkRateLimit(`enrollments:${session.user.id}`, rateLimits.sensitive);
    if (!rateLimit.success) return rateLimitResponse(rateLimit.resetTime);

    const { courseId } = await request.json();

    if (!courseId) {
      return NextResponse.json({ error: 'กรุณาระบุคอร์ส' }, { status: 400 });
    }

    // Check if course exists
    const [course] = await db
      .select(activeCourseColumns)
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);

    if (!course || course.status !== 'published') {
      return NextResponse.json({ error: 'ไม่พบคอร์สนี้' }, { status: 404 });
    }

    // Check if already enrolled
    const [existingEnrollment] = await db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.userId, session.user.id),
          eq(enrollments.courseId, courseId)
        )
      )
      .limit(1);

    if (existingEnrollment?.revokedAt) {
      return NextResponse.json({ error: ACCESS_WITHDRAWN_MESSAGE }, { status: 403 });
    }
    if (existingEnrollment) {
      return NextResponse.json(
        { error: 'คุณลงทะเบียนคอร์สนี้แล้ว', enrollment: existingEnrollment },
        { status: 400 }
      );
    }

    const [lessonResult] = await db
      .select({ lessonCount: count(lessons.id) })
      .from(lessons)
      .where(eq(lessons.courseId, courseId));
    try {
      requireCourseHasLessons(lessonResult?.lessonCount ?? 0);
    } catch {
      return NextResponse.json({ error: COURSE_NOT_READY }, { status: 409 });
    }

    // Check if course is free or paid
    const price = parseFloat(course.price || '0');
    
    if (price > 0) {
      return NextResponse.json(
        { error: 'คอร์สนี้ต้องชำระเงินก่อนลงทะเบียน' },
        { status: 402 }
      );
    }

    const fulfillment = await fulfillFreeEnrollment({
      userId: session.user.id,
      courseIds: [courseId],
    });
    if (fulfillment.status === 'already_fulfilled') {
      return NextResponse.json(
        { error: 'คุณลงทะเบียนคอร์สนี้แล้ว' },
        { status: 400 }
      );
    }

    // Send enrollment email (non-blocking)
    if (session.user.email) {
      const recipientEmail = session.user.email;
      const recipientName = session.user.name || 'ผู้เรียน';
      runAfterResponse(async () => {
        const sent = await sendEnrollmentEmail({
          email: recipientEmail,
          name: recipientName,
          courseName: course.title,
          courseSlug: course.slug,
        });
        if (sent === false) {
          logEvent('enrollments.email_delivery_incomplete', 'warn');
        }
      }, 'enrollments.email_failed');
    }

    return NextResponse.json(
      { 
        message: 'ลงทะเบียนสำเร็จ!',
        course: {
          id: course.id,
          title: course.title,
          slug: course.slug,
        }
      },
      { status: 201 }
    );
  } catch (error) {
    logError(error, { action: 'enrollments.create_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}

