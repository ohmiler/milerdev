import type { Metadata } from 'next';
import { requireAdminPage } from '@/lib/auth/admin-page';
import LessonSlideDeck from '@/components/admin/LessonSlideDeck';

export const metadata: Metadata = {
  title: 'สไลด์บทเรียน',
};

interface LessonSlidesPageProps {
  params: Promise<{ lessonId: string }>;
}

export default async function LessonSlidesPage({ params }: LessonSlidesPageProps) {
  await requireAdminPage();
  const { lessonId } = await params;

  return <LessonSlideDeck lessonId={lessonId} />;
}
