'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { normalizeLessonSearch } from '@/lib/learning/lesson-search';
import { groupBySection, hasSections } from '@/lib/courses/course-structure';
import { BookOpen, Check, ChevronLeft, ChevronRight, Lock, SearchX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { cn } from '@/lib/utils';

interface Lesson {
  id: string;
  title: string;
  videoDuration: number | null;
  isFreePreview: boolean | null;
  sectionId?: string | null;
  sectionTitle?: string | null;
}

interface LessonListProps {
  lessons: Lesson[];
  courseSlug: string;
  currentLessonId?: string;
  isEnrolled?: boolean;
  completedLessonIds?: Set<string>;
  onLockedClick?: (lessonId: string) => void;
  searchQuery?: string;
  onClearSearch?: () => void;
}

const LESSONS_PER_PAGE = 20;

const formatDuration = (seconds: number | null) => {
  if (!seconds || seconds <= 0) return null;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

export default function LessonList({
  lessons,
  courseSlug,
  currentLessonId,
  isEnrolled = false,
  completedLessonIds,
  onLockedClick,
  searchQuery = '',
  onClearSearch,
}: LessonListProps) {
  const currentItemRef = useRef<HTMLAnchorElement | null>(null);
  const currentLessonPage = useMemo(() => {
    if (!currentLessonId) return 0;
    const index = lessons.findIndex((lesson) => lesson.id === currentLessonId);
    return index >= 0 ? Math.floor(index / LESSONS_PER_PAGE) : 0;
  }, [lessons, currentLessonId]);
  const normalizedSearch = normalizeLessonSearch(searchQuery);
  const isSearching = normalizedSearch !== '';
  const [pagination, setPagination] = useState({ lessonId: currentLessonId, search: normalizedSearch, page: currentLessonPage });
  const filteredLessons = isSearching
    ? lessons.filter((lesson) => normalizeLessonSearch(lesson.title).includes(normalizedSearch))
    : lessons;
  const totalPages = Math.ceil(filteredLessons.length / LESSONS_PER_PAGE);
  const requestedPage = pagination.lessonId === currentLessonId && pagination.search === normalizedSearch
    ? pagination.page : isSearching ? 0 : currentLessonPage;
  const page = Math.max(0, Math.min(requestedPage, totalPages - 1));
  const paginatedLessons = filteredLessons.slice(page * LESSONS_PER_PAGE, (page + 1) * LESSONS_PER_PAGE);

  useEffect(() => {
    currentItemRef.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [currentLessonId]);

  if (lessons.length === 0) {
    return (
      <Empty className="border" role="status">
        <EmptyHeader>
          <EmptyMedia variant="icon"><BookOpen aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>ยังไม่มีบทเรียน</EmptyTitle>
          <EmptyDescription>เนื้อหาของคอร์สกำลังอยู่ระหว่างการเตรียมพร้อม</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  if (filteredLessons.length === 0) {
    return (
      <Empty className="border" role="status">
        <EmptyHeader>
          <EmptyMedia variant="icon"><SearchX aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>ไม่พบบทเรียนที่ตรงกับ &ldquo;{searchQuery}&rdquo;</EmptyTitle>
          <EmptyDescription>ลองใช้คำค้นที่สั้นลงหรือสะกดคำใหม่อีกครั้ง</EmptyDescription>
        </EmptyHeader>
        {onClearSearch ? (
          <EmptyContent>
            <Button type="button" variant="outline" onClick={onClearSearch}>
              ล้างคำค้นหา
            </Button>
          </EmptyContent>
        ) : null}
      </Empty>
    );
  }

  const renderLesson = ({ lesson, index: originalIndex }: { lesson: Lesson; index: number }) => {
    const isLocked = !isEnrolled && !lesson.isFreePreview;
    const isCurrent = lesson.id === currentLessonId;
    const isCompleted = completedLessonIds?.has(lesson.id) ?? false;
    const meta = formatDuration(lesson.videoDuration) ?? (lesson.isFreePreview && !isEnrolled ? 'บทเรียนทดลอง' : null);
    const number = String(originalIndex + 1).padStart(2, '0');
    const hasStatus = isLocked || isCurrent || isCompleted;

    const itemClassName = cn(
      'grid h-auto min-h-15 w-full items-center justify-normal gap-3 rounded-xl px-3 py-2.5 text-left whitespace-normal',
      hasStatus ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[auto_minmax(0,1fr)]',
      isCurrent && 'ring-1 ring-link/25',
      isLocked && 'text-muted-foreground hover:text-foreground',
    );

    const badgeClassName = cn(
      'min-w-8 justify-center font-mono tabular-nums',
      isCompleted && !isCurrent && 'border-transparent bg-[var(--color-success-soft)] text-[var(--color-success-strong)]',
      isLocked && 'border-transparent bg-muted text-muted-foreground',
    );

    const content = (
      <>
        <Badge variant={isCurrent ? 'default' : 'secondary'} className={badgeClassName}>
          {number}
        </Badge>
        <span className="min-w-0">
          <strong className={cn('line-clamp-2 text-sm leading-snug text-current', isCurrent ? 'font-semibold' : 'font-medium')}>{lesson.title}</strong>
          {/* The badge already numbers the lesson; the line under the title shows only what the badge does not. */}
          {meta ? <small className="mt-0.5 block text-caption text-muted-foreground tabular-nums">{meta}</small> : null}
        </span>
        {hasStatus ? (
          <span
            className={cn(
              'flex shrink-0 items-center gap-1 text-caption font-medium',
              isCurrent
                ? 'text-link'
                : isCompleted
                  ? 'text-[var(--color-success-strong)]'
                  : 'text-muted-foreground',
            )}
          >
            {isLocked ? (
              <><Lock className="size-3" aria-hidden="true" />ล็อก</>
            ) : isCurrent ? (
              <>
                {isCompleted ? <Check className="size-3.5 text-[var(--color-success-strong)]" aria-hidden="true" /> : null}
                กำลังเรียน
              </>
            ) : (
              <><Check className="size-3.5" aria-hidden="true" />จบแล้ว</>
            )}
          </span>
        ) : null}
      </>
    );

    return (
      <li key={lesson.id}>
        {isLocked ? (
          <Button type="button" variant="ghost" className={itemClassName} onClick={() => onLockedClick?.(lesson.id)} aria-label={`บทที่ ${originalIndex + 1} ${lesson.title}, ต้องลงทะเบียนเรียนก่อน`}>
            {content}
          </Button>
        ) : (
          <Button asChild variant={isCurrent ? 'secondary' : 'ghost'} className={itemClassName}>
            <Link ref={isCurrent ? currentItemRef : null} href={`/courses/${courseSlug}/learn/${lesson.id}`} aria-current={isCurrent ? 'page' : undefined}>
              {content}
            </Link>
          </Button>
        )}
      </li>
    );
  };
  const indexedPage = paginatedLessons.map((lesson) => ({
    lesson,
    index: lessons.findIndex((item) => item.id === lesson.id),
  }));

  return (
    <div>
      <p role="status" aria-live="polite" className="mb-3 text-sm text-muted-foreground">{isSearching ? "ผลการค้นหา" : "ทั้งหมด"} {filteredLessons.length} บท · แสดง {page * LESSONS_PER_PAGE + 1}–{Math.min((page + 1) * LESSONS_PER_PAGE, filteredLessons.length)}</p>
      {hasSections(lessons) && !isSearching ? (
        <div className="flex flex-col gap-4">
          {groupBySection(indexedPage).map((group) => (
            <div key={group.key}>
              {group.title && (
                <h3 className="mb-2 px-3 text-caption font-semibold text-muted-foreground wrap-anywhere">{group.title}</h3>
              )}
              <ol className="grid gap-2">{group.items.map(renderLesson)}</ol>
            </div>
          ))}
        </div>
      ) : (
        <ol className="grid gap-2">{indexedPage.map(renderLesson)}</ol>
      )}

      {totalPages > 1 && (
        <nav className="mt-4 flex items-center justify-between gap-3 border-t pt-4" aria-label="หน้ารายการบทเรียน">
          <Button size="icon" className="min-h-11 min-w-11" variant="ghost" type="button" onClick={() => setPagination({ lessonId: currentLessonId, search: normalizedSearch, page: Math.max(0, page - 1) })} disabled={page === 0} aria-label="หน้าบทเรียนก่อนหน้า">
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="text-caption tabular-nums text-muted-foreground">หน้า {page + 1} / {totalPages}</span>
          <Button size="icon" className="min-h-11 min-w-11" variant="ghost" type="button" onClick={() => setPagination({ lessonId: currentLessonId, search: normalizedSearch, page: Math.min(totalPages - 1, page + 1) })} disabled={page === totalPages - 1} aria-label="หน้าบทเรียนถัดไป">
            <ChevronRight aria-hidden="true" />
          </Button>
        </nav>
      )}
    </div>
  );
}
