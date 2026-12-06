import { NextResponse } from 'next/server';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/helpers';
import { createAuditLogValues, getAuditContext } from '@/lib/auditLog';
import { db } from '@/lib/db';
import { activePaymentColumns, type ActivePayment } from '@/lib/db/projections';
import { auditLogs, bundleCourses, bundles, courses, payments, users } from '@/lib/db/schema';
import { sendEnrollmentEmail, sendPaymentConfirmation } from '@/lib/notifications/email';
import { fulfillManualPayment } from '@/lib/commerce/payment-fulfillment';
import { MAX_RECONCILIATION_RETRIES } from '@/lib/commerce/reconciliation';
import { logError } from '@/lib/error-handler';

const reconciliationActionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(5).max(500),
}).strict();

class ReconciliationConflict extends Error {}

function getAffectedRows(result: unknown): number | null {
  const candidate = Array.isArray(result) ? result[0] : result;
  if (!candidate || typeof candidate !== 'object' || !('affectedRows' in candidate)) return null;
  const affectedRows = Number((candidate as { affectedRows: unknown }).affectedRows);
  return Number.isFinite(affectedRows) ? affectedRows : null;
}

// POST /api/admin/reconciliation/[paymentId]/retry
export async function POST(
  request: Request,
  { params }: { params: Promise<{ paymentId: string }> },
) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const parsedBody = reconciliationActionSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: 'กรุณาระบุ action และเหตุผลอย่างน้อย 5 ตัวอักษร' },
        { status: 400 },
      );
    }

    const { paymentId } = await params;
    const [payment] = await db
      .select(activePaymentColumns)
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1);

    if (!payment) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }
    if (payment.method !== 'promptpay') {
      return NextResponse.json(
        { error: 'Only PromptPay payments can be reconciled manually' },
        { status: 400 },
      );
    }
    if (payment.status !== 'verifying' && payment.status !== 'failed') {
      return NextResponse.json(
        { error: `Cannot reconcile payment with status: ${payment.status}` },
        { status: 400 },
      );
    }
    if ((payment.retryCount ?? 0) >= MAX_RECONCILIATION_RETRIES) {
      return NextResponse.json(
        { error: `Maximum retries (${MAX_RECONCILIATION_RETRIES}) reached` },
        { status: 400 },
      );
    }

    const { action, reason } = parsedBody.data;
    const auditContext = await getAuditContext();
    if (action === 'reject') {
      await db.transaction(async (tx) => {
        const updateResult = await tx
          .update(payments)
          .set({
            status: 'failed',
            retryCount: (payment.retryCount ?? 0) + 1,
            lastRetryAt: new Date(),
          })
          .where(and(eq(payments.id, payment.id), eq(payments.status, payment.status)));
        if (getAffectedRows(updateResult) !== 1) throw new ReconciliationConflict(payment.id);
        await tx.insert(auditLogs).values(createAuditLogValues({
          userId: session.user.id,
          action: 'update',
          entityType: 'payment',
          entityId: payment.id,
          oldValue: `status: ${payment.status}`,
          newValue: `status: failed; reconciliation rejected; reason: ${reason}`,
        }, auditContext));
      });

      return NextResponse.json({
        success: true,
        message: 'Payment marked as failed',
        status: 'failed',
      });
    }

    const result = await fulfillManualPayment({
      paymentId: payment.id,
      allowedMethod: 'promptpay',
      actorId: session.user.id,
      reason,
      auditContext,
    });
    if (result.status === 'rejected') {
      const status = result.code === 'PAYMENT_STATE_RACE' ? 409 : 400;
      return NextResponse.json({ error: result.code }, { status });
    }

    if (result.status === 'fulfilled') {
      sendApprovalMessages(payment).catch((error) => {
        logError(error, { action: 'admin.reconciliation.payment_id.retry.email_failed' });
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Payment approved and entitlement reconciled',
      status: 'completed',
      enrolled: result.enrolledCount,
    });
  } catch (error) {
    if (error instanceof ReconciliationConflict) {
      return NextResponse.json(
        { error: 'สถานะรายการถูกเปลี่ยนไปแล้ว กรุณาโหลดข้อมูลใหม่' },
        { status: 409 },
      );
    }
    logError(error, { action: 'admin.reconciliation.payment_id.retry.reconcile_failed' });
    return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
  }
}

async function sendApprovalMessages(payment: ActivePayment) {
  if (!payment.userId || (!payment.courseId && !payment.bundleId)) return;

  const [user] = await db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, payment.userId))
    .limit(1);

  if (!user?.email || !user.name) return;

  if (payment.courseId) {
    const [course] = await db
      .select({ title: courses.title, slug: courses.slug })
      .from(courses)
      .where(eq(courses.id, payment.courseId))
      .limit(1);
    if (!course) return;

    await Promise.all([
      sendPaymentConfirmation({
        email: user.email,
        name: user.name,
        courseName: course.title,
        amount: Number(payment.amount),
        paymentId: payment.id,
      }),
      sendEnrollmentEmail({
        email: user.email,
        name: user.name,
        courseName: course.title,
        courseSlug: course.slug,
      }),
    ]);
    return;
  }

  if (payment.bundleId) {
    const [[bundle], includedCourses] = await Promise.all([
      db
        .select({ title: bundles.title })
        .from(bundles)
        .where(eq(bundles.id, payment.bundleId))
        .limit(1),
      db
        .select({ slug: courses.slug })
        .from(bundleCourses)
        .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
        .where(eq(bundleCourses.bundleId, payment.bundleId))
        .orderBy(asc(bundleCourses.orderIndex)),
    ]);
    if (!bundle) return;

    await Promise.all([
      sendPaymentConfirmation({
        email: user.email,
        name: user.name,
        courseName: `${bundle.title} (ชุดคอร์ส)`,
        amount: Number(payment.amount),
        paymentId: payment.id,
      }),
      sendEnrollmentEmail({
        email: user.email,
        name: user.name,
        courseName: `${bundle.title} (${includedCourses.length} courses)`,
        courseSlug: includedCourses[0]?.slug ?? '',
      }),
    ]);
  }
}
