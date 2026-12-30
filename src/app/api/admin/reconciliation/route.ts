import { NextResponse } from 'next/server';
import { and, asc, desc, eq, gte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/helpers';
import { createAuditLogValues, getAuditContext } from '@/lib/auditLog';
import { db } from '@/lib/db';
import { getAffectedRows, likeContainsSql, likePrefixSql } from '@/lib/db/compat';
import { auditLogs, payments, users, courses, bundles } from '@/lib/db/schema';
import { SLIP_REFUSAL_PREFIX, slipRefusalReason } from '@/lib/admin/slip-refusal';
import { logError } from '@/lib/error-handler';

const bulkReconciliationSchema = z.object({
    action: z.literal('mark_failed'),
    paymentIds: z.array(z.string().min(1)).min(1).max(50),
    reason: z.string().trim().min(5).max(500),
}).strict();

// Route modules may only export handlers, so the UI keeps its own copy of this page size.
const RECONCILIATION_PAGE_SIZE = 50;

const reconciliationQuerySchema = z.object({
    // 'slip_refused' is the part of 'pending' where a buyer did send a slip, so they may have paid.
    status: z.enum(['verifying', 'slip_refused', 'failed', 'pending']).default('verifying'),
    // Open cases never age out of the queue by default; a day window is an explicit narrowing.
    days: z.union([z.literal('all'), z.coerce.number().int().min(1).max(90)]).default('all'),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    q: z.string().trim().max(100).optional(),
});

class BulkReconciliationConflict extends Error {}

const slipRefusedSql = sql`EXISTS (
    SELECT 1 FROM audit_logs refusal
    WHERE refusal.entity_type = 'payment'
      AND refusal.entity_id = payments.id
      AND refusal.new_value LIKE ${`${SLIP_REFUSAL_PREFIX}%`}
)`;

/** The newest reason a slip did not go through, for each of these payments that has one. */
async function loadLastSlipRefusals(paymentIds: string[]) {
    const latest = new Map<string, { reason: string; at: Date | null }>();
    if (paymentIds.length === 0) return latest;
    const rows = await db
        .select({ paymentId: auditLogs.entityId, newValue: auditLogs.newValue, at: auditLogs.createdAt })
        .from(auditLogs)
        .where(and(
            eq(auditLogs.entityType, 'payment'),
            sql`${auditLogs.entityId} IN (SELECT value FROM json_each(${JSON.stringify(paymentIds)}))`,
            likePrefixSql(auditLogs.newValue, SLIP_REFUSAL_PREFIX),
        ))
        .orderBy(desc(auditLogs.createdAt));
    for (const row of rows) {
        const reason = slipRefusalReason(row.newValue);
        if (reason && row.paymentId && !latest.has(row.paymentId)) latest.set(row.paymentId, { reason, at: row.at });
    }
    return latest;
}

// GET /api/admin/reconciliation - List payments needing reconciliation
export async function GET(request: Request) {
    try {
        const authResult = await requireAdmin();
        if (authResult instanceof NextResponse) return authResult;

        const { searchParams } = new URL(request.url);
        const parsedQuery = reconciliationQuerySchema.safeParse(Object.fromEntries(searchParams));
        if (!parsedQuery.success) {
            return NextResponse.json({ error: 'พารามิเตอร์ไม่ถูกต้อง' }, { status: 400 });
        }
        const { status, days, page } = parsedQuery.data;
        const query = parsedQuery.data.q || undefined;

        const sinceCondition = days === 'all'
            ? undefined
            : gte(payments.createdAt, new Date(Date.now() - days * 24 * 60 * 60 * 1000));
        const searchCondition = query
            ? or(
                likePrefixSql(payments.id, query),
                likeContainsSql(users.email, query),
            )
            : undefined;
        const listWhere = and(
            eq(payments.status, status === 'slip_refused' ? 'pending' : status),
            eq(payments.method, 'promptpay'),
            status === 'slip_refused' ? slipRefusedSql : undefined,
            sinceCondition,
            searchCondition,
        );

        const [results, [countRow], [summary]] = await Promise.all([
            db
                .select({
                    id: payments.id,
                    userId: payments.userId,
                    courseId: payments.courseId,
                    bundleId: payments.bundleId,
                    amount: payments.amount,
                    currency: payments.currency,
                    method: payments.method,
                    status: payments.status,
                    itemTitle: payments.itemTitle,
                    slipUrl: payments.slipUrl,
                    retryCount: payments.retryCount,
                    lastRetryAt: payments.lastRetryAt,
                    createdAt: payments.createdAt,
                    userName: users.name,
                    userEmail: users.email,
                    courseTitle: courses.title,
                    bundleTitle: bundles.title,
                })
                .from(payments)
                .leftJoin(users, eq(payments.userId, users.id))
                .leftJoin(courses, eq(payments.courseId, courses.id))
                .leftJoin(bundles, eq(payments.bundleId, bundles.id))
                .where(listWhere)
                // Oldest first so the longest-waiting case is handled first; id keeps pages stable on ties.
                .orderBy(asc(payments.createdAt), asc(payments.id))
                .limit(RECONCILIATION_PAGE_SIZE)
                .offset((page - 1) * RECONCILIATION_PAGE_SIZE),
            db
                .select({ total: sql<number>`COUNT(*)` })
                .from(payments)
                .leftJoin(users, eq(payments.userId, users.id))
                .where(listWhere),
            // Summary covers the selected time window for every status; it ignores the search text.
            db
                .select({
                    verifying: sql<number>`SUM(CASE WHEN ${payments.status} = 'verifying' THEN 1 ELSE 0 END)`,
                    failed: sql<number>`SUM(CASE WHEN ${payments.status} = 'failed' THEN 1 ELSE 0 END)`,
                    pending: sql<number>`SUM(CASE WHEN ${payments.status} = 'pending' THEN 1 ELSE 0 END)`,
                    slipRefused: sql<number>`SUM(CASE WHEN ${payments.status} = 'pending' AND ${slipRefusedSql} THEN 1 ELSE 0 END)`,
                })
                .from(payments)
                .where(and(eq(payments.method, 'promptpay'), sinceCondition)),
        ]);

        const total = Number(countRow?.total || 0);
        const lastSlipRefusals = await loadLastSlipRefusals(results.map((payment) => payment.id));

        return NextResponse.json({
            payments: results.map((payment) => ({
                ...payment,
                lastSlipRefusal: lastSlipRefusals.get(payment.id) ?? null,
            })),
            summary: {
                verifying: Number(summary?.verifying || 0),
                failed: Number(summary?.failed || 0),
                pending: Number(summary?.pending || 0),
                slipRefused: Number(summary?.slipRefused || 0),
            },
            pagination: {
                page,
                pageSize: RECONCILIATION_PAGE_SIZE,
                total,
                totalPages: Math.max(1, Math.ceil(total / RECONCILIATION_PAGE_SIZE)),
            },
            filter: { status, days, q: query ?? null },
        });
    } catch (error) {
        logError(error, { action: 'admin.reconciliation.fetch_failed' });
        return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
    }
}

// POST /api/admin/reconciliation - Bulk action on payments
export async function POST(request: Request) {
    try {
        const authResult = await requireAdmin();
        if (authResult instanceof NextResponse) return authResult;
        const { session } = authResult;

        const parsedBody = bulkReconciliationSchema.safeParse(
            await request.json().catch(() => null),
        );
        if (!parsedBody.success) {
            return NextResponse.json(
                { error: 'กรุณาเลือก 1-50 รายการและระบุเหตุผลอย่างน้อย 5 ตัวอักษร' },
                { status: 400 },
            );
        }

        // Sort payment IDs deterministically so audit rows are recorded in stable order.
        const paymentIds = [...new Set(parsedBody.data.paymentIds)].sort();
        const reason = parsedBody.data.reason;
        const auditContext = await getAuditContext();
        const idsJson = JSON.stringify(paymentIds);
        const nowMs = Date.now();
        const newAuditValue = `status: failed; bulk reconciliation; reason: ${reason}`;
        const auditRows = paymentIds.map((paymentId) => createAuditLogValues({
            userId: session.user.id,
            action: 'update',
            entityType: 'payment',
            entityId: paymentId,
            oldValue: 'status: verifying',
            newValue: newAuditValue,
        }, auditContext));
        const auditPayloadJson = JSON.stringify(
            auditRows.map((row) => ({ id: row.id, entityId: row.entityId })),
        );

        // Execute all-or-none status update and audit insertion in a single atomic D1 batch.
        // Using `json_each` keeps bound parameters constant (~11 params) even for 50 payments.
        const batchResults = await db.batch([
            db
                .update(payments)
                .set({ status: 'failed' })
                .where(and(
                    sql`${payments.id} IN (SELECT value FROM json_each(${idsJson}))`,
                    eq(payments.status, 'verifying'),
                    eq(payments.method, 'promptpay'),
                    sql`(
                        SELECT COUNT(*) FROM ${payments} p2
                        WHERE p2.id IN (SELECT value FROM json_each(${idsJson}))
                          AND p2.status = 'verifying'
                          AND p2.method = 'promptpay'
                    ) = ${paymentIds.length}`,
                )),
            // Column order matches `auditLogs` in src/lib/db/schema.ts:
            // id, user_id, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent, created_at.
            db.insert(auditLogs).select(sql`
                SELECT
                    json_extract(j.value, '$.id'),
                    ${session.user.id},
                    'update',
                    'payment',
                    json_extract(j.value, '$.entityId'),
                    'status: verifying',
                    ${newAuditValue},
                    ${auditContext.ipAddress},
                    ${auditContext.userAgent},
                    ${nowMs}
                FROM json_each(${auditPayloadJson}) j
                INNER JOIN ${payments} p
                    ON p.id = json_extract(j.value, '$.entityId')
                WHERE p.status = 'failed'
                  AND p.method = 'promptpay'
                  AND (
                      SELECT COUNT(*) FROM ${payments} p2
                      WHERE p2.id IN (SELECT value FROM json_each(${idsJson}))
                        AND p2.status = 'failed'
                        AND p2.method = 'promptpay'
                  ) = ${paymentIds.length}
                  AND NOT EXISTS (
                      SELECT 1 FROM ${auditLogs} al
                      WHERE al.entity_type = 'payment'
                        AND al.entity_id = p.id
                        AND al.action = 'update'
                        AND al.new_value LIKE 'status: failed;%'
                  )
            `),
        ]);

        if (getAffectedRows(batchResults[0]) !== paymentIds.length) {
            throw new BulkReconciliationConflict();
        }

        return NextResponse.json({ message: `Marked ${paymentIds.length} payments as failed` });
    } catch (error) {
        if (error instanceof BulkReconciliationConflict) {
            return NextResponse.json(
                { error: 'บางรายการถูกเปลี่ยนสถานะไปแล้ว กรุณาโหลดข้อมูลใหม่' },
                { status: 409 },
            );
        }
        logError(error, { action: 'admin.reconciliation.action_failed' });
        return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
    }
}

