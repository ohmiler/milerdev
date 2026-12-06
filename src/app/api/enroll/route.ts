import { NextResponse } from "next/server";
import { logError, logEvent } from '@/lib/error-handler';
import { runAfterResponse } from '@/lib/runtime/background-task';
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { enrollments, courses } from "@/lib/db/schema";
import { eq, and, isNull } from "drizzle-orm";
import { sendEnrollmentEmail } from "@/lib/notifications/email";
import { z } from "zod";
import { checkRateLimit, rateLimits, rateLimitResponse } from "@/lib/security/rate-limit";
import { COURSE_NOT_READY, requireCourseHasLessons } from "@/lib/courses/availability";
import { fulfillFreeEnrollment } from '@/lib/commerce/free-enrollment-fulfillment';
import { ACCESS_WITHDRAWN_MESSAGE } from '@/lib/learning/enrollment-access';

// Validation schema
const enrollSchema = z.object({
    courseId: z.string().trim().min(1, "Course ID is required"),
    // Accepted and ignored so callers attempting the retired paymentId path receive 402
    // for paid courses rather than a generic 400, while unknown fields are rejected by .strict().
    paymentId: z.string().optional(),
}).strict();

// POST /api/enroll - Enroll in a free course
export async function POST(request: Request) {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const rateLimit = checkRateLimit(`enroll:${session.user.id}`, rateLimits.sensitive);
        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }

        const body = await request.json().catch(() => null);
        const validation = enrollSchema.safeParse(body);
        
        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.issues[0]?.message || "Course ID is required" },
                { status: 400 }
            );
        }
        
        const { courseId } = validation.data;

        // Check if course exists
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
            return NextResponse.json({ error: "Course not found" }, { status: 404 });
        }

        // Check if already enrolled
        const existingEnrollment = await db.query.enrollments.findFirst({
            where: and(
                eq(enrollments.userId, session.user.id),
                eq(enrollments.courseId, courseId)
            ),
        });

        if (existingEnrollment?.revokedAt) {
            // A completed payment does not undo an admin's revocation; only an admin restores it.
            return NextResponse.json({ error: ACCESS_WITHDRAWN_MESSAGE }, { status: 403 });
        }
        if (existingEnrollment) {
            return NextResponse.json(
                { error: "Already enrolled in this course" },
                { status: 400 }
            );
        }

        // Calculate effective price (use promo price if active)
        const originalPrice = parseFloat(course.price || '0');
        const now = new Date();
        const hasPromo = course.promoPrice !== null && course.promoPrice !== undefined;
        const promoStartOk = !course.promoStartsAt || new Date(course.promoStartsAt) <= now;
        const promoEndOk = !course.promoEndsAt || new Date(course.promoEndsAt) >= now;
        const isPromoActive = hasPromo && promoStartOk && promoEndOk;
        const coursePrice = isPromoActive ? parseFloat(course.promoPrice!.toString()) : originalPrice;

        if (!Number.isFinite(coursePrice) || coursePrice > 0) {
            return NextResponse.json(
                { error: "Payment required for this course" },
                { status: 402 }
            );
        }

        try {
            requireCourseHasLessons(course.lessons.length);
        } catch {
            return NextResponse.json({ error: COURSE_NOT_READY }, { status: 409 });
        }

        // Create free enrollment
        const freeFulfillment = await fulfillFreeEnrollment({
            userId: session.user.id,
            courseIds: [courseId],
        });
        const enrollment = freeFulfillment.created[0];
        if (!enrollment) {
            return NextResponse.json(
                { error: "Already enrolled in this course" },
                { status: 400 }
            );
        }

        // Send enrollment email (non-blocking)
        if (session.user.email && session.user.name) {
            const recipientEmail = session.user.email;
            const recipientName = session.user.name;
            runAfterResponse(async () => {
                const sent = await sendEnrollmentEmail({
                    email: recipientEmail,
                    name: recipientName,
                    courseName: course.title,
                    courseSlug: course.slug,
                });
                if (sent === false) {
                    logEvent('enroll.email_delivery_incomplete', 'warn');
                }
            }, 'enroll.email_failed');
        }

        return NextResponse.json(enrollment, { status: 201 });
    } catch (error) {
        logError(error instanceof Error ? error : new Error(String(error)), { action: 'enroll.create_failed' });
        return NextResponse.json(
            { error: "Failed to enroll" },
            { status: 500 }
        );
    }
}

// GET /api/enroll?courseId=xxx - Check enrollment status
export async function GET(request: Request) {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ enrolled: false });
        }

        const { searchParams } = new URL(request.url);
        const courseId = searchParams.get("courseId");

        if (!courseId) {
            return NextResponse.json(
                { error: "Course ID required" },
                { status: 400 }
            );
        }

        const enrollment = await db.query.enrollments.findFirst({
            where: and(
                eq(enrollments.userId, session.user.id),
                eq(enrollments.courseId, courseId),
                isNull(enrollments.revokedAt),
            ),
        });

        return NextResponse.json({
            enrolled: !!enrollment,
            enrollment: enrollment || null,
        });
    } catch (error) {
        logError(error instanceof Error ? error : new Error(String(error)), { action: 'enroll.check_failed' });
        return NextResponse.json(
            { error: "Failed to check enrollment" },
            { status: 500 }
        );
    }
}
