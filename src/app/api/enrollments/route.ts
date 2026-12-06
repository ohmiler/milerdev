import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { activeCourseColumns } from '@/lib/db/projections';
import { enrollments, courses } from '@/lib/db/schema';
import { eq, and, desc, isNull } from 'drizzle-orm';
import { handleFreeCourseEnrollment } from '@/lib/commerce/free-enrollment-handler';
import { logError } from '@/lib/error-handler';

// GET /api/enrollments - Get user's enrollments
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get user enrollments with course details in a single query (eliminates N+1 problem)
    const userEnrollments = await db
      .select({
        enrollment: enrollments,
        course: activeCourseColumns,
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(and(eq(enrollments.userId, session.user.id), isNull(enrollments.revokedAt)))
      .orderBy(desc(enrollments.enrolledAt));

    // Format result
    const result = userEnrollments.map(({ enrollment, course }) => ({
      ...enrollment,
      course,
    }));

    return NextResponse.json({ enrollments: result });
  } catch (error) {
    logError(error, { action: 'enrollments.fetch_failed' });
    return NextResponse.json(
      { error: 'Failed to fetch enrollments' },
      { status: 500 }
    );
  }
}

// POST /api/enrollments - Compatibility route for free course enrollment (including active 0-THB promos)
export async function POST(request: Request) {
  return handleFreeCourseEnrollment(request, {
    rateLimitPrefix: 'enrollments',
    locale: 'th',
    responseShape: 'wrapped',
    emailAction: 'enrollments.email_failed',
    errorAction: 'enrollments.create_failed',
  });
}

