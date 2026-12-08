import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { bundles, bundleCourses, courses } from '@/lib/db/schema';
import { eq, asc } from 'drizzle-orm';
import { requirePublishedBundleCourses } from '@/lib/commerce/bundle-commerce';
import { checkRateLimit, getClientThrottleKey, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import { logError } from '@/lib/error-handler';

// GET /api/bundles - List published bundles
export async function GET(request: Request) {
    try {
        const rateLimit = checkRateLimit(`bundles:${getClientThrottleKey(request)}`, rateLimits.general);
        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }
        const allBundles = await db
            .select()
            .from(bundles)
            .where(eq(bundles.status, 'published'))
            .orderBy(asc(bundles.createdAt));

        const bundlesWithCourses = await Promise.all(
            allBundles.map(async (bundle) => {
                const bCourses = await db
                    .select({
                        courseId: bundleCourses.courseId,
                        orderIndex: bundleCourses.orderIndex,
                        courseTitle: courses.title,
                        courseSlug: courses.slug,
                        coursePrice: courses.price,
                        courseThumbnail: courses.thumbnailUrl,
                        courseDescription: courses.description,
                        courseStatus: courses.status,
                    })
                    .from(bundleCourses)
                    .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
                    .where(eq(bundleCourses.bundleId, bundle.id))
                    .orderBy(asc(bundleCourses.orderIndex));

                try {
                    requirePublishedBundleCourses(bCourses.map((course) => ({
                        id: course.courseId,
                        status: course.courseStatus,
                    })));
                } catch {
                    return null;
                }

                const totalOriginalPrice = bCourses.reduce(
                    (sum, c) => sum + parseFloat(c.coursePrice || '0'), 0
                );

                return {
                    ...bundle,
                    courses: bCourses,
                    courseCount: bCourses.length,
                    totalOriginalPrice,
                    discount: totalOriginalPrice > 0
                        ? Math.round((1 - parseFloat(bundle.price) / totalOriginalPrice) * 100)
                        : 0,
                };
            })
        );

        return NextResponse.json({ bundles: bundlesWithCourses.filter(Boolean) });
    } catch (error) {
        logError(error, { action: 'bundles.fetch_failed' });
        return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
    }
}

