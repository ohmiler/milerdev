import 'server-only';

import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { db } from '@/lib/db';
import { courses, enrollments } from '@/lib/db/schema';
import { sendEnrollmentEmail } from '@/lib/notifications/email';
import { runInBackground } from '@/lib/runtime/background';
import { rateLimitResponse, rateLimits } from '@/lib/security/rate-limit';
import { COURSE_NOT_READY, requireCourseHasLessons } from '@/lib/courses/availability';
import { fulfillFreeEnrollment } from '@/lib/commerce/free-enrollment-fulfillment';
import { ACCESS_WITHDRAWN_MESSAGE } from '@/lib/learning/enrollment-access';
import { logError } from '@/lib/error-handler';

const freeEnrollSchema = z.object({
  courseId: z.string().trim().min(1, 'Course ID is required'),
  // Accepted and ignored so callers attempting the retired paymentId path receive 402
  // for paid courses rather than a generic 400, while unknown fields are rejected by .strict().
  paymentId: z.string().optional(),
}).strict();

export interface FreeEnrollmentRouteOptions {
  rateLimitPrefix: 'enroll' | 'enrollments';
  locale: 'en' | 'th';
  responseShape: 'enrollment' | 'wrapped';
  emailAction: string;
  errorAction: string;
}

export function resolveEffectiveCoursePrice(course: {
  price: string | null;
  promoPrice: string | null;
  promoStartsAt: Date | string | null;
  promoEndsAt: Date | string | null;
}, now = new Date()): number {
  const originalPrice = parseFloat(course.price || '0');
  const hasPromo = course.promoPrice !== null && course.promoPrice !== undefined;
  const promoStartOk = !course.promoStartsAt || new Date(course.promoStartsAt) <= now;
  const promoEndOk = !course.promoEndsAt || new Date(course.promoEndsAt) >= now;
  const isPromoActive = hasPromo && promoStartOk && promoEndOk;
  return isPromoActive ? parseFloat(course.promoPrice!.toString()) : originalPrice;
}

/**
 * Shared authoritative handler for direct free-course enrollments (including active 0-THB promos).
 * Used by both `POST /api/enroll` and compatibility route `POST /api/enrollments`.
 */
export async function handleFreeCourseEnrollment(
  request: Request,
  options: FreeEnrollmentRouteOptions,
): Promise<Response> {
  const th = options.locale === 'th';

  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json(
        { error: th ? 'กรุณาเข้าสู่ระบบก่อน' : 'Unauthorized' },
        { status: 401 },
      );
    }

    const rateLimit = await consumeAuthRateLimit({
      namespace: options.rateLimitPrefix,
      identifier: session.user.id,
      ...rateLimits.sensitive,
    }).catch(() => null);
    if (!rateLimit) {
      return authRateLimitUnavailableResponse();
    }
    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit.resetTime);
    }

    const body = await request.json().catch(() => null);
    const validation = freeEnrollSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: th ? 'กรุณาระบุคอร์ส' : (validation.error.issues[0]?.message || 'Course ID is required') },
        { status: 400 },
      );
    }

    const { courseId } = validation.data;

    const course = await db.query.courses.findFirst({
      where: eq(courses.id, courseId),
      columns: {
        id: true,
        title: true,
        slug: true,
        status: true,
        price: true,
        promoPrice: true,
        promoStartsAt: true,
        promoEndsAt: true,
      },
      with: { lessons: { columns: { id: true } } },
    });

    if (!course || course.status !== 'published') {
      return NextResponse.json(
        { error: th ? 'ไม่พบคอร์สนี้' : 'Course not found' },
        { status: 404 },
      );
    }

    const existingEnrollment = await db.query.enrollments.findFirst({
      where: and(
        eq(enrollments.userId, session.user.id),
        eq(enrollments.courseId, courseId),
      ),
    });

    if (existingEnrollment?.revokedAt) {
      // A completed payment or free enrollment does not undo an admin's revocation.
      return NextResponse.json({ error: ACCESS_WITHDRAWN_MESSAGE }, { status: 403 });
    }
    if (existingEnrollment) {
      return NextResponse.json(
        th
          ? { error: 'คุณลงทะเบียนคอร์สนี้แล้ว', enrollment: existingEnrollment }
          : { error: 'Already enrolled in this course' },
        { status: 400 },
      );
    }

    const coursePrice = resolveEffectiveCoursePrice(course);
    if (!Number.isFinite(coursePrice) || coursePrice !== 0) {
      return NextResponse.json(
        { error: th ? 'คอร์สนี้ต้องชำระเงินก่อนลงทะเบียน' : 'Payment required for this course' },
        { status: 402 },
      );
    }

    try {
      requireCourseHasLessons(course.lessons.length);
    } catch {
      return NextResponse.json({ error: COURSE_NOT_READY }, { status: 409 });
    }

    const freeFulfillment = await fulfillFreeEnrollment({
      userId: session.user.id,
      courseIds: [courseId],
    });
    const enrollment = freeFulfillment.created[0];
    if (!enrollment || freeFulfillment.status === 'already_fulfilled') {
      return NextResponse.json(
        { error: th ? 'คุณลงทะเบียนคอร์สนี้แล้ว' : 'Already enrolled in this course' },
        { status: 400 },
      );
    }

    if (session.user.email) {
      runInBackground(sendEnrollmentEmail({
        email: session.user.email,
        name: session.user.name || 'ผู้เรียน',
        courseName: course.title,
        courseSlug: course.slug,
      }).catch((err) => logError(
        err instanceof Error ? err : new Error(String(err)),
        { action: options.emailAction },
      )));
    }

    if (options.responseShape === 'wrapped') {
      return NextResponse.json(
        {
          message: 'ลงทะเบียนสำเร็จ!',
          course: {
            id: course.id,
            title: course.title,
            slug: course.slug,
          },
        },
        { status: 201 },
      );
    }

    return NextResponse.json(enrollment, { status: 201 });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), {
      action: options.errorAction,
    });
    return NextResponse.json(
      { error: th ? 'เกิดข้อผิดพลาด กรุณาลองใหม่' : 'Failed to enroll' },
      { status: 500 },
    );
  }
}
