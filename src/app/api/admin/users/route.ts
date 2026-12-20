import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { likeContainsSql } from '@/lib/db/compat';
import { enrollments, users } from '@/lib/db/schema';
import { desc, sql, eq, and, or, gte, lte, isNull, isNotNull } from 'drizzle-orm';
import { adminUserLifecycleFilterSchema } from '@/lib/validations/admin';

const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(['all', 'admin', 'instructor', 'student']).default('all'),
  status: adminUserLifecycleFilterSchema.default('all'),
  search: z.string().trim().max(200).optional(),
  sortBy: z.enum(['createdAt', 'name', 'email', 'role', 'enrollmentCount']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  dateFrom: z.string().trim().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid dateFrom').optional(),
  dateTo: z.string().trim().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid dateTo').optional(),
});

// GET /api/admin/users - Get all users with stats and advanced filtering
export async function GET(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const parsedQuery = adminUsersQuerySchema.safeParse({
      page: searchParams.get('page') || undefined,
      limit: searchParams.get('limit') || undefined,
      role: searchParams.get('role') || undefined,
      status: searchParams.get('status') || undefined,
      search: searchParams.get('search') || undefined,
      sortBy: searchParams.get('sortBy') || undefined,
      sortOrder: searchParams.get('sortOrder') || undefined,
      dateFrom: searchParams.get('dateFrom') || undefined,
      dateTo: searchParams.get('dateTo') || undefined,
    });
    if (!parsedQuery.success) {
      const isStatusError = parsedQuery.error.issues.some((issue) => issue.path[0] === 'status');
      return NextResponse.json(
        {
          error: isStatusError ? 'ตัวกรองสถานะบัญชีไม่ถูกต้อง' : 'พารามิเตอร์ไม่ถูกต้อง',
          code: 'INVALID_FILTER',
        },
        { status: 400 },
      );
    }
    const { page, limit, role, status, search, sortBy, sortOrder, dateFrom, dateTo } = parsedQuery.data;
    const offset = (page - 1) * limit;

    // Build conditions
    const conditions = [];
    
    if (role !== 'all') {
      conditions.push(eq(users.role, role));
    }

    if (status === 'active') {
      conditions.push(isNull(users.deactivatedAt));
    } else if (status === 'inactive') {
      conditions.push(isNotNull(users.deactivatedAt));
    }
    
    if (search) {
      conditions.push(
        or(
          likeContainsSql(users.name, search),
          likeContainsSql(users.email, search),
        )
      );
    }

    if (dateFrom) {
      conditions.push(gte(users.createdAt, new Date(dateFrom)));
    }

    if (dateTo) {
      conditions.push(lte(users.createdAt, new Date(dateTo)));
    }

    const enrollmentCounts = db
      .select({
        userId: enrollments.userId,
        enrollmentCount: sql<number>`COUNT(*)`.as('enrollment_count'),
      })
      .from(enrollments)
      .groupBy(enrollments.userId)
      .as('enrollment_counts');

    // Build order
    const enrollmentCountExpression = sql<number>`COALESCE(${enrollmentCounts.enrollmentCount}, 0)`;
    const orderColumn = sortBy === 'name' ? users.name : 
                        sortBy === 'email' ? users.email :
                        sortBy === 'role' ? users.role :
                        sortBy === 'enrollmentCount' ? enrollmentCountExpression :
                        users.createdAt;

    // Parallelize independent queries using Promise.all() (async-parallel rule)
    const whereCondition = conditions.length > 0 ? and(...conditions) : undefined;
    
    const [userList, totalCountResult, statsResult] = await Promise.all([
      // Get users
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          avatarUrl: users.avatarUrl,
          emailVerifiedAt: users.emailVerifiedAt,
          createdAt: users.createdAt,
          deactivatedAt: users.deactivatedAt,
          enrollmentCount: enrollmentCountExpression,
        })
        .from(users)
        .leftJoin(enrollmentCounts, eq(enrollmentCounts.userId, users.id))
        .where(whereCondition)
        .orderBy(sortOrder === 'asc' ? orderColumn : desc(orderColumn))
        .limit(limit)
        .offset(offset),
      // Get total count with filters
      db
        .select({ count: sql<number>`count(*)` })
        .from(users)
        .where(whereCondition),
      // Get role stats (always total, unfiltered)
      db
        .select({
          total: sql<number>`count(*)`,
          active: sql<number>`sum(case when ${users.deactivatedAt} is null then 1 else 0 end)`,
          inactive: sql<number>`sum(case when ${users.deactivatedAt} is not null then 1 else 0 end)`,
          admins: sql<number>`sum(case when role = 'admin' then 1 else 0 end)`,
          instructors: sql<number>`sum(case when role = 'instructor' then 1 else 0 end)`,
          students: sql<number>`sum(case when role = 'student' then 1 else 0 end)`,
        })
        .from(users),
    ]);

    const totalCount = Number(totalCountResult[0]?.count ?? 0);
    const stats = statsResult[0];

    const usersWithCounts = userList.map((user) => ({
      ...user,
      enrollmentCount: Number(user.enrollmentCount || 0),
      lifecycleStatus: user.deactivatedAt === null ? 'active' : 'inactive',
    }));

    return NextResponse.json({
      users: usersWithCounts,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
      stats: {
        total: Number(stats?.total ?? 0),
        active: Number(stats?.active ?? 0),
        inactive: Number(stats?.inactive ?? 0),
        admins: Number(stats?.admins ?? 0),
        instructors: Number(stats?.instructors ?? 0),
        students: Number(stats?.students ?? 0),
      },
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.users.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}
