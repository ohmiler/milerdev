import Image from 'next/image';
import Link from 'next/link';
import { Play } from 'lucide-react';

import SectionHeader from '@/components/layout/SectionHeader';
import { HOME_LEARNING_PAGE_SCREEN, HOME_LESSON_SCREEN, pickFeaturedLesson } from '@/lib/home/course-showcase';
import type { HomeFreeLessonPreview } from '@/lib/home/free-lesson';
import { cn } from '@/lib/utils';

function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The real product before the price (ADR 0021, 0028): the starting course's free lessons, each a link a
 * visitor can open without an account, beside a picture of one of them. The lesson in the picture is the one
 * marked in the list, and both open it.
 */
export default function HomeLessonPreview({ preview }: { preview: HomeFreeLessonPreview }) {
  const featured = pickFeaturedLesson(preview.lessons);
  const screen = featured.id === HOME_LESSON_SCREEN.lessonId ? HOME_LESSON_SCREEN : HOME_LEARNING_PAGE_SCREEN;

  return (
    <section
      data-home-section="lesson-preview"
      aria-labelledby="home-lesson-title"
      className="bg-background py-16 sm:py-20 lg:py-24"
    >
      <div className="container grid items-center gap-6 sm:gap-9 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div className="min-w-0">
          <SectionHeader
            id="home-lesson-title"
            size="section"
            title="เปิดบทเรียนจริงได้เลย ไม่ต้องสมัครสมาชิก"
            description="เห็นวิธีสอน เสียง และโค้ดจริงก่อนตัดสินใจ"
          />
          <ul className="-mx-3 mt-3 sm:-mx-4 sm:mt-5.5" aria-label={`บทเรียนฟรีของ ${preview.courseTitle}`}>
            {preview.lessons.map((lesson) => {
              const isFeatured = lesson.id === featured.id;
              return (
                <li key={lesson.id}>
                  <Link
                    href={lesson.href}
                    className={cn(
                      'grid min-h-13 grid-cols-[1.125rem_minmax(0,1fr)_auto] items-center gap-3.5 rounded-xl px-3 py-2 leading-normal transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none sm:px-4',
                      isFeatured ? 'bg-secondary font-semibold' : 'hover:bg-muted',
                    )}
                  >
                    <Play className="size-4 fill-current text-link" aria-hidden="true" />
                    <span>{lesson.title}</span>
                    {lesson.durationSeconds ? (
                      <span className={cn('tabular-nums', !isFeatured && 'text-muted-foreground')}>{formatClock(lesson.durationSeconds)}</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <Link
          href={featured.href}
          aria-label={`เปิดบทเรียน ${featured.title}`}
          className="group relative order-first block overflow-hidden rounded-2xl bg-navy shadow-[var(--academy-shadow-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 sm:rounded-3xl lg:order-last"
        >
          <Image
            src={screen.src}
            alt={screen.alt}
            width={screen.width}
            height={screen.height}
            sizes="(min-width: 1280px) 680px, (min-width: 1024px) 55vw, 100vw"
            className="block h-auto w-full transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transform-none"
          />
          <span
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 grid size-17 -translate-1/2 place-items-center rounded-full bg-background text-link transition-transform duration-200 group-hover:scale-[1.07] motion-reduce:transition-none motion-reduce:group-hover:scale-100 sm:size-22"
          >
            <Play className="ml-1 size-7 fill-current sm:size-8" />
          </span>
        </Link>
      </div>
    </section>
  );
}
