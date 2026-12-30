import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { auth } from '@/lib/auth';
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { requirePublishedBundleCourses, requireReadyBundleCourses } from '@/lib/commerce/bundle-commerce';
import { COURSE_NOT_READY, requireCourseHasLessons } from '@/lib/courses/availability';
import { db, type AppDatabase } from '@/lib/db';
import { activeCourseColumns } from '@/lib/db/projections';
import {
  bundleCourses,
  bundles,
  courses,
  enrollments,
  lessons,
  payments,
} from '@/lib/db/schema';
import { loadPromptPayPresentation } from '@/lib/commerce/promptpay-presentation';
import { canReusePromptPayIntent, PROMPTPAY_INTENT_TTL_MS } from '@/lib/commerce/promptpay-intent';
import { createPromptPayQr } from '@/lib/commerce/promptpay-qr';
import { checkRateLimit, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import { logError } from '@/lib/error-handler';
import { ACCESS_WITHDRAWN_MESSAGE, BUNDLE_ACCESS_WITHDRAWN_MESSAGE } from '@/lib/learning/enrollment-access';

const intentSchema = z.object({
  courseId: z.string().min(1).max(36).optional(),
  bundleId: z.string().min(1).max(36).optional(),
  expectedAmount: z.string().regex(/^\d{1,8}\.\d{2}$/).optional(),
}).strict().superRefine((value, context) => {
  if (Boolean(value.courseId) === Boolean(value.bundleId)) {
    context.addIssue({ code: 'custom', message: 'Exactly one payment target is required' });
  }
});

function unavailable(code: string, status: 400 | 403 | 404 | 409 = 409): never {
  throw Object.assign(new Error(code), { status });
}

/**
 * The attempt this buyer already has open for the same product at the same price. Only the latest pending
 * attempt counts, because payment-records.ts lets only the latest one take a slip.
 */
async function findReusableAttempt(
  tx: AppDatabase,
  { userId, targetType, targetId, amount, now }: {
    userId: string;
    targetType: 'course' | 'bundle';
    targetId: string;
    amount: number;
    now: Date;
  },
) {
  const [latest] = await tx.select({
    id: payments.id,
    userId: payments.userId,
    courseId: payments.courseId,
    bundleId: payments.bundleId,
    amount: payments.amount,
    currency: payments.currency,
    method: payments.method,
    status: payments.status,
    createdAt: payments.createdAt,
  }).from(payments)
    .where(and(
      eq(payments.userId, userId),
      eq(targetType === 'course' ? payments.courseId : payments.bundleId, targetId),
      eq(payments.status, 'pending'),
    ))
    .orderBy(desc(payments.createdAt), desc(payments.id))
    .limit(1);
  if (!latest?.createdAt || !canReusePromptPayIntent(latest, { userId, targetType, amount, now })) return null;
  return { paymentId: latest.id, createdAt: latest.createdAt };
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const rateLimit = await consumeAuthRateLimit({
      namespace: 'promptpay-intent',
      identifier: session.user.id!,
      ...rateLimits.sensitive,
    }).catch(() => null);
    if (!rateLimit) return authRateLimitUnavailableResponse();
    if (!rateLimit.success) return rateLimitResponse(rateLimit.resetTime);

    const parsed = intentSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payment target' }, { status: 400 });
    }

    const now = new Date();
    // Match DATETIME(0) precision before insert: MySQL rounds fractional seconds up.
    // Using the same stored time for expiry avoids briefly treating a new intent as future-dated.
    const intentCreatedAt = new Date(Math.floor(now.getTime() / 1000) * 1000);
    const created = { paymentId: crypto.randomUUID(), createdAt: intentCreatedAt };
    const result = await db.transaction(async (tx) => {
      if (parsed.data.courseId) {
        const [course] = await tx.select(activeCourseColumns).from(courses)
          .where(eq(courses.id, parsed.data.courseId));
        if (!course || course.status !== 'published') unavailable('COURSE_NOT_AVAILABLE', 404);

        const [lessonResult] = await tx.select({ lessonCount: count(lessons.id) })
          .from(lessons)
          .where(eq(lessons.courseId, course.id));
        try {
          requireCourseHasLessons(lessonResult?.lessonCount ?? 0);
        } catch {
          unavailable(COURSE_NOT_READY);
        }

        const [existingEnrollment] = await tx.select({ id: enrollments.id, revokedAt: enrollments.revokedAt })
          .from(enrollments)
          .where(and(
            eq(enrollments.userId, session.user.id),
            eq(enrollments.courseId, course.id),
          ))
          .limit(1);
        if (existingEnrollment?.revokedAt) unavailable(ACCESS_WITHDRAWN_MESSAGE, 403);
        if (existingEnrollment) unavailable('ALREADY_ENROLLED', 400);

        const [verifyingPayment] = await tx.select({ id: payments.id })
          .from(payments)
          .where(and(
            eq(payments.userId, session.user.id),
            eq(payments.courseId, course.id),
            eq(payments.status, 'verifying'),
          ))
          .limit(1);
        if (verifyingPayment) {
          unavailable('มีรายการชำระเงินที่กำลังตรวจสอบอยู่สำหรับคอร์สนี้ กรุณารอผลตรวจสอบก่อนชำระใหม่', 409);
        }

        const originalPrice = Number(course.price);
        const promoActive = course.promoPrice !== null
          && (!course.promoStartsAt || course.promoStartsAt <= now)
          && (!course.promoEndsAt || course.promoEndsAt >= now);
        let amount = promoActive ? Number(course.promoPrice) : originalPrice;

        amount = Math.round(amount * 100) / 100;
        if (!Number.isFinite(amount) || amount <= 0) unavailable('PAYMENT_AMOUNT_INVALID', 400);
        if (parsed.data.expectedAmount !== undefined && parsed.data.expectedAmount !== amount.toFixed(2)) {
          unavailable('ราคาเปลี่ยนแปลง กรุณาตรวจสอบรายการและยืนยันยอดใหม่');
        }
        const open = await findReusableAttempt(tx, {
          userId: session.user.id, targetType: 'course', targetId: course.id, amount, now,
        });
        if (open) return { ...open, amount, itemTitle: course.title, resumed: true };

        await tx.insert(payments).values({
          id: created.paymentId,
          userId: session.user.id,
          courseId: course.id,
          amount: amount.toFixed(2),
          currency: 'THB',
          method: 'promptpay',
          itemTitle: course.title,
          status: 'pending',
          createdAt: intentCreatedAt,
        });
        return { ...created, amount, itemTitle: course.title, resumed: false };
      }

      const bundleId = parsed.data.bundleId!;
      const includedCourses = await tx.select({
        id: courses.id,
        status: courses.status,
      }).from(bundleCourses)
        .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
        .where(eq(bundleCourses.bundleId, bundleId))
        .orderBy(asc(courses.id));
      try {
        requirePublishedBundleCourses(includedCourses);
      } catch {
        unavailable('BUNDLE_NOT_AVAILABLE');
      }

      const lessonCountRows = await tx.select({
        courseId: lessons.courseId,
        lessonCount: count(lessons.id),
      }).from(lessons)
        .where(inArray(lessons.courseId, includedCourses.map((course) => course.id)))
        .groupBy(lessons.courseId);
      const lessonCounts = new Map(lessonCountRows.map((row) => [row.courseId, row.lessonCount]));
      try {
        requireReadyBundleCourses(includedCourses.map((course) => ({
          ...course,
          lessonCount: lessonCounts.get(course.id) ?? 0,
        })));
      } catch {
        unavailable('BUNDLE_NOT_READY');
      }

      const [bundle] = await tx.select().from(bundles)
        .where(eq(bundles.id, bundleId));
      if (!bundle || bundle.status !== 'published') unavailable('BUNDLE_NOT_AVAILABLE', 404);

      const enrolledRows = await tx.select({ courseId: enrollments.courseId, revokedAt: enrollments.revokedAt })
        .from(enrollments)
        .where(eq(enrollments.userId, session.user.id));
      const enrolledIds = new Set(enrolledRows.map((row) => row.courseId));
      // Paying would not restore a revoked course, so the bundle is not for sale to this learner.
      const revokedIds = new Set(enrolledRows.flatMap((row) => (row.revokedAt ? [row.courseId] : [])));
      if (includedCourses.some((course) => revokedIds.has(course.id))) unavailable(BUNDLE_ACCESS_WITHDRAWN_MESSAGE, 403);
      if (includedCourses.every((course) => enrolledIds.has(course.id))) {
        unavailable('ALREADY_ENROLLED', 400);
      }

      const [verifyingPayment] = await tx.select({ id: payments.id })
        .from(payments)
        .where(and(
          eq(payments.userId, session.user.id),
          eq(payments.bundleId, bundle.id),
          eq(payments.status, 'verifying'),
        ))
        .limit(1);
      if (verifyingPayment) {
        unavailable('มีรายการชำระเงินที่กำลังตรวจสอบอยู่สำหรับชุดคอร์สนี้ กรุณารอผลตรวจสอบก่อนชำระใหม่', 409);
      }

      const amount = Number(bundle.price);
      if (!Number.isFinite(amount) || amount <= 0) unavailable('PAYMENT_AMOUNT_INVALID', 400);
      if (parsed.data.expectedAmount !== undefined && parsed.data.expectedAmount !== amount.toFixed(2)) {
        unavailable('ราคาเปลี่ยนแปลง กรุณาตรวจสอบรายการและยืนยันยอดใหม่');
      }
      const open = await findReusableAttempt(tx, {
        userId: session.user.id, targetType: 'bundle', targetId: bundle.id, amount, now,
      });
      if (open) return { ...open, amount, itemTitle: bundle.title, resumed: true };

      await tx.insert(payments).values({
        id: created.paymentId,
        userId: session.user.id,
        bundleId: bundle.id,
        amount: amount.toFixed(2),
        currency: 'THB',
        method: 'promptpay',
        itemTitle: bundle.title,
        status: 'pending',
        createdAt: intentCreatedAt,
      });
      return { ...created, amount, itemTitle: bundle.title, resumed: false };
    });

    // The intent is already stored; without a QR the dialog shows the bank account instead.
    const promptpayQr = await createPromptPayQr(result.amount).catch((error: unknown) => {
      logError(error, { action: 'promptpay.intents.qr_failed' });
      return null;
    });

    return NextResponse.json({
      paymentId: result.paymentId,
      amount: result.amount,
      itemTitle: result.itemTitle,
      expiresAt: new Date(result.createdAt.getTime() + PROMPTPAY_INTENT_TTL_MS).toISOString(),
      promptpayQr,
      resumed: result.resumed,
    }, { status: result.resumed ? 200 : 201 });
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error
      ? Number(error.status)
      : 500;
    const message = error instanceof Error && status !== 500 ? error.message : 'Failed to create payment intent';
    if (status === 500) logError(error, { action: 'promptpay.intents.create_failed' });
    return NextResponse.json({ error: message }, { status });
  }
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  const limit = checkRateLimit(`promptpay-status:${session.user.id}`, rateLimits.sensitive);
  if (!limit.success) return rateLimitResponse(limit.resetTime);
  const parsed = z.string().min(1).max(36).safeParse(new URL(request.url).searchParams.get('paymentId'));
  if (!parsed.success) return NextResponse.json({ error: 'ข้อมูลรายการไม่ถูกต้อง' }, { status: 400 });
  try {
    const result = await loadPromptPayPresentation(session.user.id, parsed.data);
    if (!result) return NextResponse.json({ error: 'ไม่พบรายการ' }, { status: 404 });
    let promptpayQr: string | null = null;
    // An attempt takes a slip for longer than it may be paid, so the QR stops at the earlier of the two.
    const expiresAt = result.presentation.attempt?.expiresAt;
    // A payment whose slip already passed takes the slip again, but never another transfer.
    const canStillPay = result.presentation.payment.state === 'pending'
      && expiresAt != null && new Date(expiresAt).getTime() > Date.now();
    if (result.canSubmitSlip && canStillPay && result.presentation.quote?.amountDue) {
      const amountDue = Number(result.presentation.quote.amountDue);
      if (Number.isFinite(amountDue) && amountDue > 0) {
        promptpayQr = await createPromptPayQr(amountDue).catch((error: unknown) => {
          logError(error, { action: 'promptpay.intents.resume_qr_failed' });
          return null;
        });
      }
    }
    return NextResponse.json({ ...result, promptpayQr }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'ยังตรวจสอบสถานะไม่ได้' }, { status: 503 });
  }
}
