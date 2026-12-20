import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { likeContainsSql } from '@/lib/db/compat';
import { reviews, users, courses } from '@/lib/db/schema';
import { desc, eq, sql, and, or, gte, lte } from 'drizzle-orm';

const positiveIntParam = (fallback: number, label: string, max?: number) =>
  z
    .string()
    .nullable()
    .transform((value, ctx) => {
      if (value === null || value.trim() === '') return fallback;
      const trimmed = value.trim();
      if (!/^\d+$/.test(trimmed)) {
        ctx.addIssue({ code: 'custom', message: `${label}ไม่ถูกต้อง` });
        return z.NEVER;
      }
      const parsed = Number(trimmed);
      if (!Number.isSafeInteger(parsed) || parsed < 1) {
        ctx.addIssue({ code: 'custom', message: `${label}ไม่ถูกต้อง` });
        return z.NEVER;
      }
      return max ? Math.min(max, parsed) : parsed;
    });

const dateParamSchema = (label: string) =>
  z
    .string()
    .nullable()
    .transform((value, ctx) => {
      if (value === null || value.trim() === '') return undefined;
      const parsed = new Date(value.trim());
      if (Number.isNaN(parsed.getTime())) {
        ctx.addIssue({ code: 'custom', message: `${label}ไม่ถูกต้อง` });
        return z.NEVER;
      }
      return parsed;
    });

const adminReviewsQuerySchema = z.object({
  page: positiveIntParam(1, 'เลขหน้า'),
  limit: positiveIntParam(20, 'จำนวนรายการต่อหน้า', 100),
  courseId: z.string().trim().max(64, 'รหัสคอร์สไม่ถูกต้อง').nullable(),
  search: z.string().trim().max(200, 'คำค้นหายาวเกิน 200 ตัวอักษร').nullable(),
  rating: z
    .string()
    .nullable()
    .transform((value, ctx) => {
      if (value === null || value.trim() === '' || value.trim() === 'all') return undefined;
      const trimmed = value.trim();
      if (!/^[1-5]$/.test(trimmed)) {
        ctx.addIssue({ code: 'custom', message: 'คะแนนที่กรองต้องอยู่ระหว่าง 1-5' });
        return z.NEVER;
      }
      return Number(trimmed);
    }),
  hidden: z
    .string()
    .nullable()
    .transform((value, ctx) => {
      if (value === null || value.trim() === '' || value.trim() === 'all') return undefined;
      const trimmed = value.trim();
      if (trimmed === 'true') return true;
      if (trimmed === 'false') return false;
      ctx.addIssue({ code: 'custom', message: 'สถานะการซ่อนรีวิวไม่ถูกต้อง' });
      return z.NEVER;
    }),
  dateFrom: dateParamSchema('วันที่เริ่มต้น'),
  dateTo: dateParamSchema('วันที่สิ้นสุด'),
}).strict();

// GET /api/admin/reviews - Get all reviews
export async function GET(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const parsedQuery = adminReviewsQuerySchema.safeParse({
      page: searchParams.get('page'),
      limit: searchParams.get('limit'),
      courseId: searchParams.get('courseId'),
      search: searchParams.get('search'),
      rating: searchParams.get('rating'),
      hidden: searchParams.get('hidden'),
      dateFrom: searchParams.get('dateFrom'),
      dateTo: searchParams.get('dateTo'),
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        { error: parsedQuery.error.issues[0]?.message || 'พารามิเตอร์ไม่ถูกต้อง' },
        { status: 400 },
      );
    }

    const { page, limit, courseId, search, rating, hidden, dateFrom, dateTo } = parsedQuery.data;
    if (dateFrom && dateTo && dateFrom.getTime() > dateTo.getTime()) {
      return NextResponse.json(
        { error: 'วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด' },
        { status: 400 },
      );
    }

    const offset = (page - 1) * limit;

    const conditions = [];
    if (courseId && courseId !== 'all') {
      conditions.push(eq(reviews.courseId, courseId));
    }
    if (rating !== undefined) {
      conditions.push(eq(reviews.rating, rating));
    }
    if (hidden !== undefined) {
      conditions.push(eq(reviews.isHidden, hidden));
    }
    if (dateFrom) {
      conditions.push(gte(reviews.createdAt, dateFrom));
    }
    if (dateTo) {
      conditions.push(lte(reviews.createdAt, dateTo));
    }
    if (search) {
      conditions.push(
        or(
          likeContainsSql(reviews.displayName, search),
          likeContainsSql(reviews.comment, search),
          likeContainsSql(users.name, search),
          likeContainsSql(users.email, search),
          likeContainsSql(courses.title, search),
        )!
      );
    }

    const whereCondition = conditions.length > 0 ? and(...conditions) : undefined;

    const [reviewList, totalResult, statsResult, coursesList] = await Promise.all([
      db
        .select({
          id: reviews.id,
          rating: reviews.rating,
          comment: reviews.comment,
          displayName: reviews.displayName,
          isVerified: reviews.isVerified,
          isHidden: reviews.isHidden,
          createdAt: reviews.createdAt,
          userId: reviews.userId,
          courseId: reviews.courseId,
          userName: users.name,
          userEmail: users.email,
          courseTitle: courses.title,
          courseSlug: courses.slug,
          courseStatus: courses.status,
        })
        .from(reviews)
        .leftJoin(users, eq(reviews.userId, users.id))
        .leftJoin(courses, eq(reviews.courseId, courses.id))
        .where(whereCondition)
        .orderBy(desc(reviews.createdAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)` })
        .from(reviews)
        .leftJoin(users, eq(reviews.userId, users.id))
        .leftJoin(courses, eq(reviews.courseId, courses.id))
        .where(whereCondition),
      db
        .select({
          total: sql<number>`count(*)`,
          avgRating: sql<number>`ROUND(AVG(rating), 1)`,
          // SUM over zero rows is NULL; the page formats these as numbers.
          hidden: sql<number>`coalesce(sum(case when is_hidden = true then 1 else 0 end), 0)`,
          verified: sql<number>`coalesce(sum(case when is_verified = true then 1 else 0 end), 0)`,
        })
        .from(reviews),
      db
        .select({ id: courses.id, title: courses.title })
        .from(courses)
        .orderBy(courses.title),
    ]);

    return NextResponse.json({
      reviews: reviewList,
      courses: coursesList,
      stats: {
        total: Number(statsResult[0]?.total ?? 0),
        avgRating: statsResult[0]?.avgRating == null ? null : Number(statsResult[0].avgRating),
        hidden: Number(statsResult[0]?.hidden ?? 0),
        verified: Number(statsResult[0]?.verified ?? 0),
      },
      pagination: {
        page,
        limit,
        total: totalResult[0]?.count ?? 0,
        totalPages: Math.ceil((totalResult[0]?.count ?? 0) / limit),
      },
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.reviews.fetch_failed' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
