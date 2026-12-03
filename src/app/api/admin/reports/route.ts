import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { payments, enrollments, users, courses, bundles } from '@/lib/db/schema';
import { desc, eq, sql, gte, count } from 'drizzle-orm';

// GET /api/admin/reports - Get comprehensive report data
export async function GET(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const periodRaw = parseInt(searchParams.get('period') || '12', 10);
    const period = Number.isFinite(periodRaw) && periodRaw > 0 ? Math.min(periodRaw, 60) : 12;
    // Calculate date range
    const startDate = new Date();
    startDate.setMonth(startDate.getMonth() - period);
    
    // Recent Activity date range (last 30 days)
    const last30Days = new Date();
    last30Days.setDate(last30Days.getDate() - 30);

    // Consolidate redundant full-table scans into conditional aggregations per table
    // and run in small parallel batches so reports never starve the 5-connection DB pool.
    const [
      paymentSummaryResult,
      userSummaryResult,
      enrollmentSummaryResult,
      totalCoursesResult,
    ] = await Promise.all([
      // Payment Overview + Recent 30-day Revenue (single scan of payments)
      db
        .select({
          total: sql<number>`COALESCE(SUM(CASE WHEN ${payments.status} = 'completed' THEN ${payments.amount} ELSE 0 END), 0)`,
          count: sql<number>`COUNT(CASE WHEN ${payments.status} = 'completed' THEN 1 END)`,
          recentRevenue: sql<number>`COALESCE(SUM(CASE WHEN ${payments.status} = 'completed' AND ${payments.createdAt} >= ${last30Days} THEN ${payments.amount} ELSE 0 END), 0)`,
        })
        .from(payments),
      // User Overview + Role Breakdown + Recent 30-day Signups (single scan of users)
      db
        .select({
          total: sql<number>`COUNT(*)`,
          admins: sql<number>`COUNT(CASE WHEN ${users.role} = 'admin' THEN 1 END)`,
          instructors: sql<number>`COUNT(CASE WHEN ${users.role} = 'instructor' THEN 1 END)`,
          students: sql<number>`COUNT(CASE WHEN ${users.role} = 'student' THEN 1 END)`,
          recentNewUsers: sql<number>`COUNT(CASE WHEN ${users.createdAt} >= ${last30Days} THEN 1 END)`,
        })
        .from(users),
      // Enrollment Overview + Completion Breakdown + Recent 30-day Enrollments (single scan of enrollments)
      db
        .select({
          total: sql<number>`COUNT(*)`,
          completed: sql<number>`COUNT(CASE WHEN ${enrollments.completedAt} IS NOT NULL THEN 1 END)`,
          inProgress: sql<number>`COUNT(CASE WHEN ${enrollments.completedAt} IS NULL AND ${enrollments.progressPercent} > 0 THEN 1 END)`,
          notStarted: sql<number>`COUNT(CASE WHEN ${enrollments.progressPercent} = 0 OR ${enrollments.progressPercent} IS NULL THEN 1 END)`,
          recentNewEnrollments: sql<number>`COUNT(CASE WHEN ${enrollments.enrolledAt} >= ${last30Days} THEN 1 END)`,
        })
        .from(enrollments),
      db.select({ count: count() }).from(courses),
    ]);

    const [
      monthlyRevenue,
      monthlyEnrollments,
      monthlyUsers,
      paymentMethods,
    ] = await Promise.all([
      // Monthly Revenue (last N months)
      db
        .select({
          month: sql<string>`DATE_FORMAT(created_at, '%Y-%m')`,
          revenue: sql<number>`COALESCE(SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END), 0)`,
          transactions: sql<number>`COUNT(CASE WHEN status = 'completed' THEN 1 END)`,
        })
        .from(payments)
        .where(gte(payments.createdAt, startDate))
        .groupBy(sql`DATE_FORMAT(created_at, '%Y-%m')`)
        .orderBy(sql`DATE_FORMAT(created_at, '%Y-%m')`),
      // Monthly Enrollments
      db
        .select({
          month: sql<string>`DATE_FORMAT(enrolled_at, '%Y-%m')`,
          count: sql<number>`COUNT(*)`,
        })
        .from(enrollments)
        .where(gte(enrollments.enrolledAt, startDate))
        .groupBy(sql`DATE_FORMAT(enrolled_at, '%Y-%m')`)
        .orderBy(sql`DATE_FORMAT(enrolled_at, '%Y-%m')`),
      // Monthly New Users
      db
        .select({
          month: sql<string>`DATE_FORMAT(created_at, '%Y-%m')`,
          count: sql<number>`COUNT(*)`,
        })
        .from(users)
        .where(gte(users.createdAt, startDate))
        .groupBy(sql`DATE_FORMAT(created_at, '%Y-%m')`)
        .orderBy(sql`DATE_FORMAT(created_at, '%Y-%m')`),
      // Payment Method Distribution
      db
        .select({
          method: payments.method,
          count: sql<number>`COUNT(*)`,
          revenue: sql<number>`COALESCE(SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END), 0)`,
        })
        .from(payments)
        .groupBy(payments.method),
    ]);

    const [
      coursePerformance,
      revenueByCourse,
      revenueByBundle,
    ] = await Promise.all([
      // Course Performance
      db
        .select({
          courseId: courses.id,
          courseTitle: courses.title,
          coursePrice: courses.price,
          enrollmentCount: sql<number>`COUNT(DISTINCT ${enrollments.id})`,
          completedCount: sql<number>`COUNT(DISTINCT CASE WHEN ${enrollments.completedAt} IS NOT NULL THEN ${enrollments.id} END)`,
          avgProgress: sql<number>`COALESCE(AVG(${enrollments.progressPercent}), 0)`,
        })
        .from(courses)
        .leftJoin(enrollments, eq(courses.id, enrollments.courseId))
        .groupBy(courses.id, courses.title, courses.price)
        .orderBy(desc(sql`COUNT(DISTINCT ${enrollments.id})`))
        .limit(10),
      // Revenue by Course (single course payments only)
      db
        .select({
          courseId: courses.id,
          courseTitle: courses.title,
          revenue: sql<number>`COALESCE(SUM(CASE WHEN ${payments.status} = 'completed' THEN ${payments.amount} ELSE 0 END), 0)`,
          transactions: sql<number>`COUNT(CASE WHEN ${payments.status} = 'completed' THEN 1 END)`,
        })
        .from(courses)
        .leftJoin(payments, eq(courses.id, payments.courseId))
        .groupBy(courses.id, courses.title)
        .orderBy(desc(sql`COALESCE(SUM(CASE WHEN ${payments.status} = 'completed' THEN ${payments.amount} ELSE 0 END), 0)`))
        .limit(10),
      // Revenue by Bundle
      db
        .select({
          bundleId: bundles.id,
          bundleTitle: bundles.title,
          revenue: sql<number>`COALESCE(SUM(CASE WHEN ${payments.status} = 'completed' THEN ${payments.amount} ELSE 0 END), 0)`,
          transactions: sql<number>`COUNT(CASE WHEN ${payments.status} = 'completed' THEN 1 END)`,
        })
        .from(bundles)
        .leftJoin(payments, eq(bundles.id, payments.bundleId))
        .groupBy(bundles.id, bundles.title)
        .orderBy(desc(sql`COALESCE(SUM(CASE WHEN ${payments.status} = 'completed' THEN ${payments.amount} ELSE 0 END), 0)`))
        .limit(10),
    ]);

    // Extract results
    const paymentSummary = paymentSummaryResult[0];
    const userSummary = userSummaryResult[0];
    const enrollmentSummary = enrollmentSummaryResult[0];
    const totalCourses = totalCoursesResult[0];

    return NextResponse.json({
      overview: {
        totalRevenue: paymentSummary?.total || 0,
        totalTransactions: paymentSummary?.count || 0,
        totalUsers: userSummary?.total || 0,
        totalEnrollments: enrollmentSummary?.total || 0,
        totalCourses: totalCourses?.count || 0,
      },
      recentStats: {
        newUsers: userSummary?.recentNewUsers || 0,
        newEnrollments: enrollmentSummary?.recentNewEnrollments || 0,
        revenue: paymentSummary?.recentRevenue || 0,
      },
      monthlyRevenue,
      monthlyEnrollments,
      monthlyUsers,
      coursePerformance,
      revenueByCourse,
      revenueByBundle,
      userStats: userSummary
        ? {
            total: userSummary.total,
            admins: userSummary.admins,
            instructors: userSummary.instructors,
            students: userSummary.students,
          }
        : { total: 0, admins: 0, instructors: 0, students: 0 },
      completionStats: enrollmentSummary
        ? {
            total: enrollmentSummary.total,
            completed: enrollmentSummary.completed,
            inProgress: enrollmentSummary.inProgress,
            notStarted: enrollmentSummary.notStarted,
          }
        : { total: 0, completed: 0, inProgress: 0, notStarted: 0 },
      paymentMethods,
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.reports.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาดในการดึงข้อมูล' },
      { status: 500 }
    );
  }
}

