import { requireAdminPage } from '@/lib/auth/admin-page';
import LessonSlideDeck from '@/components/admin/LessonSlideDeck';

interface LessonSlidesPageProps {
  params: Promise<{ lessonId: string }>;
}

export default async function LessonSlidesPage({ params }: LessonSlidesPageProps) {
  await requireAdminPage();
  const { lessonId } = await params;

  return <LessonSlideDeck lessonId={lessonId} />;
}
