import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { payments, users, courses, bundles } from '@/lib/db/schema';
import { desc, eq, sql, and, like, or } from 'drizzle-orm';

const ALLOWED_PAYMENT_STATUSES = new Set([
  'pending',
  'verifying',
  'completed',
  'failed',
  'refunded',
] as const);

const ALLOWED_PAYMENT_METHODS = new Set([
  'stripe',
  'promptpay',
  'bank_transfer',
] as const);

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

// GET /api/admin/payments - Get all payments with filters
export async function GET(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const method = searchParams.get('method');
    const search = searchParams.get('search')?.trim();
    // One learner's payments, for the learner detail page.
    const userId = searchParams.get('userId');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20') || 20));
    const offset = (page - 1) * limit;

    // Build conditions
    const conditions = [];
    if (
      status
      && status !== 'all'
      && ALLOWED_PAYMENT_STATUSES.has(status as 'pending' | 'verifying' | 'completed' | 'failed' | 'refunded')
    ) {
      conditions.push(eq(payments.status, status as 'pending' | 'verifying' | 'completed' | 'failed' | 'refunded'));
    }
    if (
      method
      && method !== 'all'
      && ALLOWED_PAYMENT_METHODS.has(method as 'stripe' | 'promptpay' | 'bank_transfer')
    ) {
      conditions.push(eq(payments.method, method as 'stripe' | 'promptpay' | 'bank_transfer'));
    }
    if (userId) {
      conditions.push(eq(payments.userId, userId));
    }

    // Search filter applied after join
    const escapedSearch = search ? escapeLike(search) : '';
    const searchConditions = escapedSearch
      ? or(
          like(payments.id, `${escapedSearch}%`),
          like(payments.itemTitle, `%${escapedSearch}%`),
          like(users.name, `%${escapedSearch}%`),
          like(users.email, `%${escapedSearch}%`),
          like(courses.title, `%${escapedSearch}%`),
          like(bundles.title, `%${escapedSearch}%`),
        )
      : undefined;

    const allConditions = [...conditions, ...(searchConditions ? [searchConditions] : [])];

    // Parallelize all independent queries using Promise.all() (async-parallel rule)
    const whereCondition = allConditions.length > 0 ? and(...allConditions) : undefined;
    
    const [paymentList, totalCountResult, statsResult] = await Promise.all([
      // Get payments with user and course info
      db
        .select({
          id: payments.id,
          amount: payments.amount,
          currency: payments.currency,
          method: payments.method,
          status: payments.status,
          stripePaymentId: payments.stripePaymentId,
          slipUrl: payments.slipUrl,
          createdAt: payments.createdAt,
          userId: payments.userId,
          courseId: payments.courseId,
          bundleId: payments.bundleId,
          itemTitle: payments.itemTitle,
          userName: users.name,
          userEmail: users.email,
          courseTitle: courses.title,
          bundleTitle: bundles.title,
        })
        .from(payments)
        .leftJoin(users, eq(payments.userId, users.id))
        .leftJoin(courses, eq(payments.courseId, courses.id))
        .leftJoin(bundles, eq(payments.bundleId, bundles.id))
        .where(whereCondition)
        .orderBy(desc(payments.createdAt))
        .limit(limit)
        .offset(offset),
      // Get total count for pagination (needs joins for search)
      db
        .select({ count: sql<number>`count(*)` })
        .from(payments)
        .leftJoin(users, eq(payments.userId, users.id))
        .leftJoin(courses, eq(payments.courseId, courses.id))
        .leftJoin(bundles, eq(payments.bundleId, bundles.id))
        .where(whereCondition),
      // Get stats
      db
        .select({
          total: sql<number>`count(*)`,
          pending: sql<number>`sum(case when status = 'pending' then 1 else 0 end)`,
          verifying: sql<number>`sum(case when status = 'verifying' then 1 else 0 end)`,
          completed: sql<number>`sum(case when status = 'completed' then 1 else 0 end)`,
          failed: sql<number>`sum(case when status = 'failed' then 1 else 0 end)`,
          refunded: sql<number>`sum(case when status = 'refunded' then 1 else 0 end)`,
          totalRevenue: sql<number>`sum(case when status = 'completed' then amount else 0 end)`,
        })
        .from(payments),
    ]);

    const totalCount = totalCountResult[0]?.count ?? 0;
    const stats = statsResult[0];

    return NextResponse.json({
      payments: paymentList,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
      stats: {
        total: stats?.total || 0,
        pending: stats?.pending || 0,
        verifying: stats?.verifying || 0,
        completed: stats?.completed || 0,
        failed: stats?.failed || 0,
        refunded: stats?.refunded || 0,
        totalRevenue: stats?.totalRevenue || 0,
      },
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.payments.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}

