import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { db } from '@/lib/db';
import { bundles, bundleCourses, courses, enrollments, lessons } from '@/lib/db/schema';
import { eq, and, count, inArray } from 'drizzle-orm';
import { sendEnrollmentEmail } from '@/lib/notifications/email';
import { runInBackground } from '@/lib/runtime/background';
import { rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import { requirePublishedBundleCourses, requireReadyBundleCourses } from '@/lib/commerce/bundle-commerce';
import { fulfillFreeEnrollment } from '@/lib/commerce/free-enrollment-fulfillment';
import { BUNDLE_ACCESS_WITHDRAWN_MESSAGE } from '@/lib/learning/enrollment-access';
import { logError } from '@/lib/error-handler';

const bundleEnrollSchema = z.object({
    bundleId: z.string().trim().min(1, 'Bundle ID is required'),
    // Accepted and ignored so callers attempting the retired paymentId path receive 402
    // for paid bundles rather than a generic 400, while unknown fields are rejected by .strict().
    paymentId: z.string().optional(),
}).strict();

// POST /api/bundles/enroll - Enroll in all courses of a free bundle
export async function POST(request: Request) {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const rateLimit = await consumeAuthRateLimit({
            namespace: 'bundles-enroll',
            identifier: session.user.id,
            ...rateLimits.sensitive,
        }).catch(() => null);
        if (!rateLimit) {
            return authRateLimitUnavailableResponse();
        }
        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }

        const parsedBody = bundleEnrollSchema.safeParse(await request.json().catch(() => null));
        if (!parsedBody.success) {
            return NextResponse.json(
                { error: parsedBody.error.issues[0]?.message || 'Bundle ID is required' },
                { status: 400 },
            );
        }
        const { bundleId } = parsedBody.data;

        // Get bundle
        const [bundle] = await db.select().from(bundles).where(eq(bundles.id, bundleId)).limit(1);
        if (!bundle || bundle.status !== 'published') {
            return NextResponse.json({ error: 'Bundle not found' }, { status: 404 });
        }

        const bundlePrice = parseFloat(bundle.price);
        if (!Number.isFinite(bundlePrice) || bundlePrice !== 0) {
            return NextResponse.json({ error: 'Payment required for this bundle' }, { status: 402 });
        }

        // Get courses in bundle
        const bCourses = await db
            .select({
                courseId: bundleCourses.courseId,
                courseTitle: courses.title,
                courseSlug: courses.slug,
                courseStatus: courses.status,
            })
            .from(bundleCourses)
            .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
            .where(eq(bundleCourses.bundleId, bundleId));

        if (bCourses.length === 0) {
            return NextResponse.json({ error: 'Bundle has no courses' }, { status: 400 });
        }

        try {
            requirePublishedBundleCourses(bCourses.map((course) => ({
                id: course.courseId,
                status: course.courseStatus,
            })));
        } catch {
            return NextResponse.json({ error: 'Bundle not available' }, { status: 409 });
        }

        const courseIds = bCourses.map((course) => course.courseId);
        // Stay below D1's 100 bound-parameter limit per statement for large bundles.
        const D1_IN_CHUNK_SIZE = 90;
        const existingEnrollments: Array<{ courseId: string; revokedAt: Date | null }> = [];
        for (let i = 0; i < courseIds.length; i += D1_IN_CHUNK_SIZE) {
            const chunk = courseIds.slice(i, i + D1_IN_CHUNK_SIZE);
            const rows = await db
                .select({ courseId: enrollments.courseId, revokedAt: enrollments.revokedAt })
                .from(enrollments)
                .where(and(
                    eq(enrollments.userId, session.user.id),
                    inArray(enrollments.courseId, chunk),
                ));
            existingEnrollments.push(...rows);
        }
        if (existingEnrollments.some((row) => row.revokedAt)) {
            return NextResponse.json({ error: BUNDLE_ACCESS_WITHDRAWN_MESSAGE }, { status: 403 });
        }

        const lessonCountRows: Array<{ courseId: string; lessonCount: number }> = [];
        for (let i = 0; i < courseIds.length; i += D1_IN_CHUNK_SIZE) {
            const chunk = courseIds.slice(i, i + D1_IN_CHUNK_SIZE);
            const rows = await db.select({
                courseId: lessons.courseId,
                lessonCount: count(lessons.id),
            }).from(lessons)
                .where(inArray(lessons.courseId, chunk))
                .groupBy(lessons.courseId);
            lessonCountRows.push(...rows);
        }
        const lessonCounts = new Map(lessonCountRows.map((row) => [row.courseId, row.lessonCount]));
        try {
            requireReadyBundleCourses(bCourses.map((course) => ({
                id: course.courseId,
                status: course.courseStatus,
                lessonCount: lessonCounts.get(course.courseId) ?? 0,
            })));
        } catch {
            return NextResponse.json({ error: 'BUNDLE_NOT_READY' }, { status: 409 });
        }

        // Enroll in each course (skip if already enrolled)
        const enrolled: string[] = [];
        const skipped: string[] = [];

        const fulfillment = await fulfillFreeEnrollment({
            userId: session.user.id,
            courseIds,
        });
        const createdCourseIds = new Set(fulfillment.created.map((entry) => entry.courseId));
        for (const course of bCourses) {
            if (createdCourseIds.has(course.courseId)) {
                enrolled.push(course.courseTitle);
            } else {
                skipped.push(course.courseTitle);
            }
        }

        // Send enrollment email for all new courses (registered with waitUntil / after)
        if (session.user.email && session.user.name && enrolled.length > 0) {
            runInBackground(sendEnrollmentEmail({
                email: session.user.email,
                name: session.user.name,
                courseName: `${bundle.title} (${enrolled.length} คอร์ส)`,
                courseSlug: bCourses[0].courseSlug,
            }).catch((err) => logError(err, { action: 'bundles.enroll.email_failed' })));
        }

        return NextResponse.json({
            message: `ลงทะเบียนชุดคอร์สสำเร็จ`,
            enrolled,
            skipped,
            totalEnrolled: enrolled.length,
            totalSkipped: skipped.length,
        }, { status: 201 });
    } catch (error) {
        logError(error, { action: 'bundles.enroll.enroll_failed' });
        return NextResponse.json({ error: 'Failed to enroll in bundle' }, { status: 500 });
    }
}

