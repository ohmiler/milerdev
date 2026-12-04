import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { enrollments, lessonProgress, lessons, courses } from '@/lib/db/schema';
import { selectContinuationLesson } from '@/lib/learning/continuation';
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
    lessons: (typeof lessons.$inferSelect)[];
    progress: {
      lessonId: string;
      completed: boolean | null;
      watchTimeSeconds: number | null;
      lastWatchedAt: Date | null;
    }[];
  };

async function getCourseWithAccess(slug: string, userId: string): Promise<CourseAccessResult> {
  const [course] = await db
    .select({ id: courses.id, slug: courses.slug, title: courses.title, status: courses.status })
    .from(courses)
    .where(eq(courses.slug, slug))
    .limit(1);

  if (!course) return { kind: 'not_found' };

  const [enrollment] = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, course.id), isNull(enrollments.revokedAt)))
    .limit(1);

  if (!enrollment) {
    if (course.status !== 'published') return { kind: 'not_found' };
    return { kind: 'access_denied', courseSlug: course.slug };
  }

  const [courseLessons, courseProgress] = await Promise.all([
    db
      .select()
      .from(lessons)
      .where(eq(lessons.courseId, course.id))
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
      .where(and(eq(lessonProgress.userId, userId), eq(lessons.courseId, course.id))),
  ]);

  return {
    kind: 'ready',
    course: { id: course.id, slug: course.slug, title: course.title },
    lessons: courseLessons,
    progress: courseProgress,
  };
}

export default async function LearnPage({ params, searchParams }: Props) {
  const session = await auth();

  if (!session?.user) {
    const { slug } = await params;
    redirect('/login?callbackUrl=/courses/' + slug + '/learn');
  }

  const { slug } = await params;
  const { payment } = await searchParams;
  const data = await getCourseWithAccess(slug, session.user.id);

  if (data.kind === 'not_found') notFound();
  if (data.kind === 'access_denied') {
    redirect(`/courses/${data.courseSlug}?access=denied`);
  }

  const { course, lessons: courseLessons, progress } = data;
  const continuationLesson = selectContinuationLesson(courseLessons, progress);

  if (continuationLesson) {
    redirect('/courses/' + slug + '/learn/' + continuationLesson.id);
  }

  return <EmptyCourseWorkspace courseTitle={course.title} courseSlug={slug} paymentSuccess={payment === 'success'} />;
}
