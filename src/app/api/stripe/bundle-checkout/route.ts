import { NextResponse } from "next/server";
import { z } from 'zod';
import { auth } from "@/lib/auth";
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from "@/lib/auth/rate-limit";
import { stripe } from "@/lib/commerce/stripe";
import { db } from "@/lib/db";
import { bundles, bundleCourses, courses, enrollments, lessons, payments } from "@/lib/db/schema";
import { eq, asc, and, count, inArray } from "drizzle-orm";
import { rateLimits, rateLimitResponse } from "@/lib/security/rate-limit";
import { requirePublishedBundleCourses, requireReadyBundleCourses } from '@/lib/commerce/bundle-commerce';
import { logError } from '@/lib/error-handler';
import { stripeBundleDescription } from '@/lib/commerce/checkout-text';
import { resolveAbsoluteImageUrl } from '@/lib/content/seo';
import { BUNDLE_ACCESS_WITHDRAWN_MESSAGE } from '@/lib/learning/enrollment-access';

const stripeBundleCheckoutRequestSchema = z.object({
    bundleId: z.string().trim().min(1).max(36),
    // Ignored: purchase attribution was removed, and pages loaded before that deploy still send it.
    exposureId: z.string().max(64).optional(),
    expectedAmount: z.string().regex(/^\d{1,8}\.\d{2}$/).optional(),
}).strict();


// POST /api/stripe/bundle-checkout - Create Stripe checkout session for bundle
export async function POST(request: Request) {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const rateLimit = await consumeAuthRateLimit({
            namespace: "stripe-checkout",
            identifier: session.user.id!,
            ...rateLimits.sensitive,
        }).catch(() => null);
        if (!rateLimit) {
            return authRateLimitUnavailableResponse();
        }
        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }

        const parsed = stripeBundleCheckoutRequestSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
            return NextResponse.json({ error: "Invalid checkout request" }, { status: 400 });
        }
        const { bundleId } = parsed.data;

        // Get bundle details
        const [bundle] = await db
            .select()
            .from(bundles)
            .where(eq(bundles.id, bundleId))
            .limit(1);

        if (!bundle || bundle.status !== "published") {
            return NextResponse.json({ error: "Bundle not found" }, { status: 404 });
        }

        const priceNumber = parseFloat(bundle.price);

        if (!Number.isFinite(priceNumber) || priceNumber <= 0) {
            return NextResponse.json(
                { error: "This bundle is free" },
                { status: 400 }
            );
        }

        // Get courses in bundle for description
        const bCourses = await db
            .select({ courseId: bundleCourses.courseId, courseTitle: courses.title, courseStatus: courses.status })
            .from(bundleCourses)
            .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
            .where(eq(bundleCourses.bundleId, bundleId))
            .orderBy(asc(bundleCourses.orderIndex));

        try {
            requirePublishedBundleCourses(bCourses.map((course) => ({
                id: course.courseId,
                status: course.courseStatus,
            })));
        } catch {
            return NextResponse.json({ error: 'Bundle not available' }, { status: 409 });
        }

        const bundleCourseIds = bCourses.map((course) => course.courseId);
        // Stay below D1's 100 bound-parameter limit per statement for large bundles.
        const D1_IN_CHUNK_SIZE = 90;
        const lessonCountRows: Array<{ courseId: string; lessonCount: number }> = [];
        for (let i = 0; i < bundleCourseIds.length; i += D1_IN_CHUNK_SIZE) {
            const chunk = bundleCourseIds.slice(i, i + D1_IN_CHUNK_SIZE);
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

        // Check if user is already enrolled in all courses
        const enrollmentChecks = await Promise.all(
            bCourses.map(async (c) => {
                const [enrollment] = await db
                    .select({ revokedAt: enrollments.revokedAt })
                    .from(enrollments)
                    .where(and(eq(enrollments.userId, session.user.id), eq(enrollments.courseId, c.courseId)))
                    .limit(1);
                return enrollment ?? null;
            })
        );
        // Paying would not restore a revoked course, so the bundle is not for sale to this learner.
        if (enrollmentChecks.some((enrollment) => enrollment?.revokedAt)) {
            return NextResponse.json({ error: BUNDLE_ACCESS_WITHDRAWN_MESSAGE }, { status: 403 });
        }
        if (enrollmentChecks.every(Boolean)) {
            return NextResponse.json(
                { error: "คุณลงทะเบียนคอร์สทั้งหมดในชุดคอร์สนี้แล้ว" },
                { status: 400 }
            );
        }

        const description = stripeBundleDescription(bCourses.map(c => c.courseTitle));

        if (parsed.data.expectedAmount !== undefined && parsed.data.expectedAmount !== priceNumber.toFixed(2)) {
            return NextResponse.json({ error: 'ราคาเปลี่ยนแปลง กรุณาตรวจสอบรายการและยืนยันยอดใหม่' }, { status: 409 });
        }

        // Prevent creating a duplicate checkout while a slip for this bundle is awaiting review.
        const [verifyingPayment] = await db
            .select({ id: payments.id, status: payments.status })
            .from(payments)
            .where(and(
                eq(payments.userId, session.user.id),
                eq(payments.bundleId, bundle.id),
                eq(payments.status, 'verifying'),
            ))
            .limit(1);
        if (verifyingPayment?.status === 'verifying') {
            return NextResponse.json(
                { error: 'มีรายการชำระเงินที่กำลังตรวจสอบอยู่สำหรับชุดคอร์สนี้ กรุณารอผลตรวจสอบก่อนชำระใหม่' },
                { status: 409 },
            );
        }

        // A checkout session is an immutable payment attempt. Reusing and repricing
        // an older pending row would let multiple Stripe sessions point at mutable
        // local state and can strand a successfully paid session.

        const paymentId = crypto.randomUUID();
        const paymentValues: typeof payments.$inferInsert = {
            id: paymentId,
            userId: session.user.id,
            bundleId: bundle.id,
            amount: priceNumber.toFixed(2),
            currency: "THB",
            method: "stripe",
            itemTitle: `📦 ${bundle.title}`,
            status: "pending",
        };
        await db.insert(payments).values(paymentValues);

        const thumbnailUrl = resolveAbsoluteImageUrl(bundle.thumbnailUrl);
        const stripeMetadata = {
            paymentId,
            userId: session.user.id,
            bundleId: bundle.id,
            type: "bundle",
        };

        // Create Stripe checkout session; mark the local pending row failed if Stripe rejects creation.
        let checkoutSession;
        try {
            checkoutSession = await stripe.checkout.sessions.create({
                mode: "payment",
                allowed_payment_method_types: ["card"],
                line_items: [
                    {
                        price_data: {
                            currency: "thb",
                            product_data: {
                                name: `📦 ${bundle.title}`,
                                description,
                                images: thumbnailUrl ? [thumbnailUrl] : undefined,
                            },
                            unit_amount: Math.round(priceNumber * 100), // Convert to satang
                        },
                        quantity: 1,
                    },
                ],
                metadata: stripeMetadata,
                payment_intent_data: {
                    metadata: stripeMetadata,
                },
                success_url: `${process.env.NEXT_PUBLIC_APP_URL}/bundles/${bundle.slug}/payment-success?session_id={CHECKOUT_SESSION_ID}`,
                cancel_url: `${process.env.NEXT_PUBLIC_APP_URL}/bundles/${bundle.slug}?payment=cancelled`,
            }, {
                idempotencyKey: `checkout:${paymentId}`,
            });
        } catch (stripeError) {
            await db
                .update(payments)
                .set({ status: "failed" })
                .where(and(eq(payments.id, paymentId), eq(payments.status, "pending")))
                .catch(() => undefined);
            throw stripeError;
        }

        return NextResponse.json({
            url: checkoutSession.url,
            sessionId: checkoutSession.id,
        });
    } catch (error) {
        logError(error, { action: 'stripe.bundle_checkout.create_failed' });
        return NextResponse.json(
            { error: "Failed to create checkout session" },
            { status: 500 }
        );
    }
}

