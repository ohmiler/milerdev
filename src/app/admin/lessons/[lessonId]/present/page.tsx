import type { Metadata } from 'next';
import { requireAdminPage } from '@/lib/auth/admin-page';
import LessonPresenterStudio from '@/components/admin/LessonPresenterStudio';

export const metadata: Metadata = {
  title: 'จอช่วยสอน',
};

interface PresenterPageProps {
  params: Promise<{ lessonId: string }>;
}

export default async function LessonPresenterPage({ params }: PresenterPageProps) {
  await requireAdminPage();
  const { lessonId } = await params;

  return <LessonPresenterStudio lessonId={lessonId} />;
}
