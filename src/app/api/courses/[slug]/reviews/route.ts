import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logError } from '@/lib/error-handler';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { reviews, courses, users, enrollments } from '@/lib/db/schema';
import { eq, and, desc, isNull, sql } from 'drizzle-orm';
import { createId } from '@paralleldrive/cuid2';
import { checkRateLimit, getClientThrottleKey, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';
import { stripHtml } from '@/lib/security/sanitize';
import { getCourseReviewStats } from '@/lib/courses/review-stats';
import { revalidateCoursePages } from '@/lib/courses/revalidate';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';

function sanitizeReviewComment(raw: string): string {
  // stripHtml() returns HTML-escaped text ("&amp;", "&lt;", "&gt;"), which React text nodes
  // would render literally. Decode back to plain text while preserving user line breaks.
  return stripHtml(raw)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim()
    .slice(0, 2000);
}

type RouteParams = { params: Promise<{ slug: string }> };

const createReviewSchema = z.object({
  rating: z
    .number({ message: 'กรุณาให้คะแนน 1-5 ดาว' })
    .int('กรุณาให้คะแนน 1-5 ดาว')
    .min(1, 'กรุณาให้คะแนน 1-5 ดาว')
    .max(5, 'กรุณาให้คะแนน 1-5 ดาว'),
  comment: z
    .string({ message: 'ความคิดเห็นต้องเป็นข้อความ' })
    .trim()
    .max(2000, 'ความคิดเห็นต้องไม่เกิน 2,000 ตัวอักษร')
    .nullish(),
});

// GET /api/courses/[slug]/reviews - Get reviews for a course (public)
export async function GET(request: Request, { params }: RouteParams) {
  try {
    // Rate limit public endpoint
    const throttleKey = getClientThrottleKey(request);
    const rl = checkRateLimit(`reviews:${throttleKey}`, rateLimits.general);
    if (!rl.success) return rateLimitResponse(rl.resetTime);

    const { slug } = await params;
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '10') || 10));
    const sortBy = searchParams.get('sort') || 'latest';
    const filterRating = searchParams.get('rating');
    const offset = (page - 1) * limit;

    // Find published course by slug
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.slug, slug), eq(courses.status, 'published')))
      .limit(1);

    if (!course) {
      return NextResponse.json({ error: 'Course not found' }, { status: 404 });
    }

    // Build conditions - only show non-hidden reviews
    const conditions = [
      eq(reviews.courseId, course.id),
      eq(reviews.isHidden, false),
      eq(reviews.isVerified, true),
    ];

    const parsedRating = filterRating && /^[1-5]$/.test(filterRating.trim())
      ? Number(filterRating.trim())
      : null;

    if (parsedRating !== null) {
      conditions.push(eq(reviews.rating, parsedRating));
    }

    const whereCondition = and(...conditions);

    // Sort
    const orderBy = sortBy === 'highest' 
      ? desc(reviews.rating)
      : sortBy === 'lowest'
        ? reviews.rating
        : desc(reviews.createdAt);

    const [reviewList, totalResult, statsResult] = await Promise.all([
      db
        .select({
          id: reviews.id,
          rating: reviews.rating,
          comment: reviews.comment,
          displayName: reviews.displayName,
          isVerified: reviews.isVerified,
          createdAt: reviews.createdAt,
          userName: users.name,
        })
        .from(reviews)
        .leftJoin(users, eq(reviews.userId, users.id))
        .where(whereCondition)
        .orderBy(orderBy, desc(reviews.id))
        .limit(limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)` })
        .from(reviews)
        .where(whereCondition),
      getCourseReviewStats(course.id),
    ]);

    const total = totalResult[0]?.count ?? 0;
    const stats = statsResult;

    return NextResponse.json({
      reviews: reviewList.map(({ userName, ...r }) => ({
        ...r,
        displayName: r.displayName || userName || 'ผู้เรียน',
      })),
      stats,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'courses.slug.reviews.fetch_failed' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/courses/[slug]/reviews - Create a review (enrolled users only)
export async function POST(request: Request, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rateLimit = checkRateLimit(`review:${session.user.id}`, rateLimits.sensitive);
    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit.resetTime);
    }

    const { slug } = await params;
    const body = await request.json().catch(() => null);
    const parsed = createReviewSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'ข้อมูลไม่ถูกต้อง' },
        { status: 400 }
      );
    }

    const { rating, comment } = parsed.data;

    // Find course
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.slug, slug))
      .limit(1);

    if (!course) {
      return NextResponse.json({ error: 'ไม่พบคอร์ส' }, { status: 404 });
    }

    // Check enrollment
    const [enrollment] = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(and(
        eq(enrollments.userId, session.user.id!),
        eq(enrollments.courseId, course.id),
        isNull(enrollments.revokedAt),
      ))
      .limit(1);

    if (!enrollment) {
      return NextResponse.json({ error: 'คุณต้องลงทะเบียนเรียนก่อนจึงจะรีวิวได้' }, { status: 403 });
    }

    // Check if already reviewed
    const [existing] = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(and(
        eq(reviews.userId, session.user.id!),
        eq(reviews.courseId, course.id)
      ))
      .limit(1);

    if (existing) {
      return NextResponse.json({ error: 'คุณรีวิวคอร์สนี้แล้ว' }, { status: 409 });
    }

    // Get user name
    const [user] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, session.user.id!))
      .limit(1);

    // Sanitize comment: strip HTML tags, decode entities for React text nodes, and cap length
    const safeComment = comment ? sanitizeReviewComment(comment) : null;

    const newReview = {
      id: createId(),
      userId: session.user.id!,
      courseId: course.id,
      rating,
      comment: safeComment || null,
      displayName: user?.name || null,
      isVerified: true,
      isHidden: false,
    };

    await db.insert(reviews).values(newReview);
    revalidateCoursePages(slug);

    return NextResponse.json({ review: newReview }, { status: 201 });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json({ error: 'คุณรีวิวคอร์สนี้แล้ว' }, { status: 409 });
    }
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'courses.slug.reviews.create_failed' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
