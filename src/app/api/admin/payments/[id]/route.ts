import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { activePaymentColumns } from '@/lib/db/projections';
import { auditLogs, payments, enrollments } from '@/lib/db/schema';
import { eq, and, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createAuditLogValues, getAuditContext } from '@/lib/auditLog';
import { fulfillManualPayment } from '@/lib/commerce/payment-fulfillment';
import {
  collectPaymentCourseIds,
  noOtherCompletedEntitlementSql,
} from '@/lib/commerce/refund-entitlements';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/admin/payments/[id] - Get single payment
export async function GET(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { id } = await params;

    const [payment] = await db
      .select(activePaymentColumns)
      .from(payments)
      .where(eq(payments.id, id))
      .limit(1);

    if (!payment) {
      return NextResponse.json({ error: 'ไม่พบรายการชำระเงิน' }, { status: 404 });
    }

    return NextResponse.json({ payment });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.payments.id.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}

// Payment attempts are immutable financial history and cannot be hard-deleted.
export async function DELETE() {
  const authResult = await requireAdmin();
  if (authResult instanceof NextResponse) return authResult;

  return NextResponse.json(
    { error: 'ไม่อนุญาตให้ลบประวัติการชำระเงิน กรุณาเปลี่ยนสถานะแทน' },
    { status: 405, headers: { Allow: 'GET, PUT' } },
  );
}

const paymentStatusActionSchema = z.object({
  status: z.enum(['completed', 'failed', 'refunded']),
  reason: z.string().trim().min(5).max(500),
  promptpayTransRef: z.string().trim().min(1).max(255).optional(),
}).strict();

class PaymentStatusConflict extends Error {}

// PUT /api/admin/payments/[id] - Update payment status
export async function PUT(request: Request, { params }: RouteParams) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const { id } = await params;
    const parsedBody = paymentStatusActionSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: 'กรุณาระบุสถานะและเหตุผลอย่างน้อย 5 ตัวอักษร' },
        { status: 400 },
      );
    }
    const { status, reason, promptpayTransRef } = parsedBody.data;
    if (promptpayTransRef && status !== 'completed') {
      return NextResponse.json(
        { error: 'สามารถระบุเลขอ้างอิงสลิปได้เฉพาะเมื่อเปลี่ยนสถานะเป็นสำเร็จเท่านั้น' },
        { status: 400 },
      );
    }

    // Get existing payment
    const [existingPayment] = await db
      .select(activePaymentColumns)
      .from(payments)
      .where(eq(payments.id, id))
      .limit(1);

    if (!existingPayment) {
      return NextResponse.json({ error: 'ไม่พบรายการชำระเงิน' }, { status: 404 });
    }

    const previousStatus = existingPayment.status;

    if (previousStatus === status) {
      return NextResponse.json({
        message: 'สถานะไม่มีการเปลี่ยนแปลง',
        previousStatus,
        newStatus: status,
      });
    }
    if (previousStatus === 'refunded') {
      return NextResponse.json({ error: 'รายการ refunded เป็นสถานะสิ้นสุดและเปิดใช้งานใหม่ไม่ได้' }, { status: 400 });
    }
    if (status === 'completed' && existingPayment.method === 'stripe') {
      return NextResponse.json({ error: 'Stripe payments must be completed by verified Stripe fulfillment' }, { status: 400 });
    }
    if (promptpayTransRef && existingPayment.method === 'stripe') {
      return NextResponse.json({ error: 'Stripe payments do not accept slip references' }, { status: 400 });
    }
    if (status === 'failed' && previousStatus !== 'pending' && previousStatus !== 'verifying') {
      return NextResponse.json({ error: `Cannot mark ${previousStatus} payment as failed` }, { status: 400 });
    }
    if (status === 'refunded' && previousStatus !== 'completed') {
      return NextResponse.json({ error: 'Only completed payments can be refunded' }, { status: 400 });
    }

    const auditContext = await getAuditContext();
    let enrolledCount = 0;
    if (status === 'completed') {
      const result = await fulfillManualPayment({
        paymentId: id,
        actorId: session.user.id,
        reason,
        auditContext,
        ...(promptpayTransRef ? { promptpayTransRef } : {}),
      });
      if (result.status === 'rejected') {
        const responseStatus =
          result.code === 'PAYMENT_STATE_RACE' || result.code === 'DUPLICATE_SLIP_REFERENCE'
            ? 409
            : 400;
        return NextResponse.json({ error: result.code }, { status: responseStatus });
      }
      enrolledCount = result.enrolledCount;
    } else {
      // Status mutation, entitlement revocation, and audit logging execute atomically
      // in a single D1 batch so concurrent refunds/updates cannot partially commit or
      // delete enrollments backed by another completed payment.
      const courseIdsToCheck =
        status === 'refunded' && previousStatus === 'completed' && existingPayment.userId
          ? [...(await collectPaymentCourseIds(db, existingPayment))]
          : [];

      const nowMs = Date.now();
      const auditValues = createAuditLogValues({
        userId: session.user.id,
        action: 'update',
        entityType: 'payment',
        entityId: id,
        oldValue: `status: ${previousStatus}`,
        newValue: `status: ${status}; reason: ${reason}`,
      }, auditContext);

      const noTransitionAuditYetSql = status === 'refunded'
        ? sql`NOT EXISTS (
            SELECT 1 FROM ${auditLogs}
            WHERE ${auditLogs.entityType} = 'payment'
              AND ${auditLogs.entityId} = ${id}
              AND ${auditLogs.action} = 'update'
              AND ${auditLogs.newValue} LIKE 'status: refunded;%'
          )`
        : sql`NOT EXISTS (
            SELECT 1 FROM ${auditLogs}
            WHERE ${auditLogs.entityType} = 'payment'
              AND ${auditLogs.entityId} = ${id}
              AND ${auditLogs.action} = 'update'
              AND ${auditLogs.newValue} LIKE 'status: failed;%'
          )`;

      type BatchStatement = Parameters<typeof db.batch>[0][number];
      const batchStatements: [BatchStatement, ...BatchStatement[]] = [
        db
          .update(payments)
          .set({ status })
          .where(and(eq(payments.id, id), eq(payments.status, previousStatus))),
        ...(status === 'refunded' && previousStatus === 'completed' && existingPayment.userId
          ? courseIdsToCheck.map((courseId) =>
              // Revoke access only if this batch transitioned the payment to `refunded`
              // and no other completed payment still grants it. A revoked row stays so
              // another grant path cannot insert a fresh enrollment.
              db.delete(enrollments).where(and(
                eq(enrollments.userId, existingPayment.userId!),
                eq(enrollments.courseId, courseId),
                isNull(enrollments.revokedAt),
                sql`EXISTS (SELECT 1 FROM ${payments} WHERE ${payments.id} = ${id} AND ${payments.status} = 'refunded')`,
                noTransitionAuditYetSql,
                noOtherCompletedEntitlementSql({
                  userId: existingPayment.userId!,
                  courseId,
                  excludingPaymentId: id,
                }),
              )),
            )
          : []),
        // Column order matches `auditLogs` in src/lib/db/schema.ts:
        // id, user_id, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent, created_at.
        db.insert(auditLogs).select(sql`
          SELECT
            ${auditValues.id},
            ${auditValues.userId},
            ${auditValues.action},
            ${auditValues.entityType},
            ${auditValues.entityId},
            ${auditValues.oldValue},
            ${auditValues.newValue},
            ${auditValues.ipAddress},
            ${auditValues.userAgent},
            ${nowMs}
          FROM ${payments}
          WHERE ${payments.id} = ${id}
            AND ${payments.status} = ${status}
            AND ${noTransitionAuditYetSql}
        `),
      ];

      const batchResults = await db.batch(batchStatements);
      if (getAffectedRows(batchResults[0]) !== 1) throw new PaymentStatusConflict(id);
    }

    return NextResponse.json({ 
      message: 'อัพเดทสถานะสำเร็จ',
      previousStatus,
      newStatus: status,
      ...(status === 'completed' && { enrolled: enrolledCount }),
    });
  } catch (error) {
    if (error instanceof PaymentStatusConflict) {
      return NextResponse.json(
        { error: 'สถานะรายการถูกเปลี่ยนไปแล้ว กรุณาโหลดข้อมูลใหม่' },
        { status: 409 },
      );
    }
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.payments.id.update_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}

