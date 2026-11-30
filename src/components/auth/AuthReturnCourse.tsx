import type { ReactNode } from 'react';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import type { AuthReturnCourse as AuthReturnCourseData } from '@/lib/courses/auth-return-course';
import { resolveCoverImage } from '@/lib/courses/cover-image';

interface AuthReturnCourseProps {
  course: AuthReturnCourseData;
  // What happens next, such as a link to the other account page.
  children?: ReactNode;
}

/** The course a visitor chose before Login or Register opened, shown above the form. */
export default function AuthReturnCourse({ course, children }: AuthReturnCourseProps) {
  const cover = resolveCoverImage(course.thumbnailUrl);

  return (
    <section aria-label="คอร์สที่คุณเลือก" className="mb-6 rounded-2xl border bg-muted/40 p-3">
      <div className="flex items-center gap-4">
        <div className="relative aspect-[16/9] w-24 shrink-0 overflow-hidden rounded-xl bg-navy">
          {cover
            ? <CourseCoverImage cover={cover} alt="" width={192} height={108} sizes="6rem" className="size-full object-cover" />
            : <CourseArtwork title={course.title} slug={course.slug} bare />}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">คอร์สที่คุณเลือก</span>
          <span className="font-semibold leading-snug">{course.title}</span>
          {course.priceLabel ? <span className="text-sm font-semibold">{course.priceLabel}</span> : null}
        </div>
      </div>
      {children ? <p className="mt-3 border-t pt-3 text-sm leading-6 text-muted-foreground [&_a]:font-semibold [&_a]:text-link [&_a]:underline-offset-4 hover:[&_a]:underline">{children}</p> : null}
    </section>
  );
}
