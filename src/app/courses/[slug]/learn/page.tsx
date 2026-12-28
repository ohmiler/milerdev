import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { requireMember } from '@/lib/auth/member-access';
import { db } from '@/lib/db';
import { enrollments, lessonProgress, lessons, courses } from '@/lib/db/schema';
import { selectContinuationLesson, type ContinuationLesson } from '@/lib/learning/continuation';
import EmptyCourseWorkspace from './EmptyCourseWorkspace';

export const metadata: Metadata = {
  title: 'เริ่มเรียน',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ payment?: string }>;
}

type CourseAccessResult =
  | { kind: 'not_found' }
  | { kind: 'access_denied'; courseSlug: string }
  | {
    kind: 'ready';
    course: { id: string; slug: string; title: string };
    lessons: ContinuationLesson[];
    progress: {
      lessonId: string;
      completed: boolean | null;
      watchTimeSeconds: number | null;
      lastWatchedAt: Date | null;
    }[];
  };

async function getCourseWithAccess(slug: string, userId: string): Promise<CourseAccessResult> {
  // One wait instead of three: the lesson order and the member's own progress are read next to the
  // access check and dropped when it fails.
  const [[course], courseLessons, courseProgress] = await Promise.all([
    db
      .select({
        id: courses.id,
        slug: courses.slug,
        title: courses.title,
        status: courses.status,
        enrollmentId: enrollments.id,
      })
      .from(courses)
      .leftJoin(enrollments, and(
        eq(enrollments.courseId, courses.id),
        eq(enrollments.userId, userId),
        isNull(enrollments.revokedAt),
      ))
      .where(eq(courses.slug, slug))
      .limit(1),
    db
      .select({ id: lessons.id, orderIndex: lessons.orderIndex })
      .from(lessons)
      .innerJoin(courses, eq(lessons.courseId, courses.id))
      .where(eq(courses.slug, slug))
      .orderBy(asc(lessons.orderIndex)),
    db
      .select({
        lessonId: lessonProgress.lessonId,
        completed: lessonProgress.completed,
        watchTimeSeconds: lessonProgress.watchTimeSeconds,
        lastWatchedAt: lessonProgress.lastWatchedAt,
      })
      .from(lessonProgress)
      .innerJoin(lessons, eq(lessonProgress.lessonId, lessons.id))
      .innerJoin(courses, eq(lessons.courseId, courses.id))
      .where(and(eq(lessonProgress.userId, userId), eq(courses.slug, slug))),
  ]);

  if (!course) return { kind: 'not_found' };
  if (!course.enrollmentId) {
    if (course.status !== 'published') return { kind: 'not_found' };
    return { kind: 'access_denied', courseSlug: course.slug };
  }

  return {
    kind: 'ready',
    course: { id: course.id, slug: course.slug, title: course.title },
    lessons: courseLessons,
    progress: courseProgress,
  };
}

export default async function LearnPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const member = await requireMember(`/courses/${slug}/learn`);

  const { payment } = await searchParams;
  const data = await getCourseWithAccess(slug, member.id);

  if (data.kind === 'not_found') notFound();
  if (data.kind === 'access_denied') {
    redirect(`/courses/${data.courseSlug}?access=denied`);
  }

  const { course, lessons: courseLessons, progress } = data;
  const continuationLesson = selectContinuationLesson(courseLessons, progress);

  if (continuationLesson) {
    if (payment === 'success') {
      redirect('/courses/' + slug + '/learn/' + continuationLesson.id + '?payment=success');
    }
    redirect('/courses/' + slug + '/learn/' + continuationLesson.id);
  }

  return <EmptyCourseWorkspace courseTitle={course.title} courseSlug={slug} paymentSuccess={payment === 'success'} />;
}
