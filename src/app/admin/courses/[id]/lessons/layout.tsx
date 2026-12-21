import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'จัดการบทเรียน',
};

export default function AdminCourseLessonsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
