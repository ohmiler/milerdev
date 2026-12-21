'use client';

import Link from 'next/link';
import { useId, useMemo, useRef, useState } from 'react';
import { BookOpen, Lock } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { readCourseChapters } from '@/lib/courses/course-chapters';
import { hasSections } from '@/lib/courses/course-structure';
import { formatCourseDuration, formatLessonClock } from '@/lib/courses/duration';
import { cn } from '@/lib/utils';

interface Lesson {
  id: string;
  title: string;
  videoDuration: number | null;
  isFreePreview: boolean | null;
  sectionId?: string | null;
  sectionTitle?: string | null;
}

interface CourseLessonListProps {
  lessons: Lesson[];
  courseSlug: string;
  courseId: string;
  isEnrolled?: boolean;
}

// A course without sections shows its first lessons; a long chapter shows its first lessons too.
const INITIAL_SHOW = 10;
const CHAPTER_INITIAL_SHOW = 8;

export default function CourseLessonList({ lessons, courseSlug, isEnrolled = false }: CourseLessonListProps) {
  const [showModal, setShowModal] = useState(false);
  const lockedTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [openChapters, setOpenChapters] = useState<ReadonlySet<string>>(new Set());
  const [expandedAccordions, setExpandedAccordions] = useState<string[] | null>(null);
  const [freeOnly, setFreeOnly] = useState(false);
  const listId = useId();
  const freePreviewCount = lessons.filter((lesson) => lesson.isFreePreview).length;
  const filterActive = freeOnly && freePreviewCount > 0;
  const indexedLessons = lessons.map((lesson, index) => ({ lesson, index }));
  // ADR 0022: sections become chapters; the free-lesson filter shows a plain list across them.
  const chapters = useMemo(
    () => (!filterActive && hasSections(lessons) ? readCourseChapters(lessons) : null),
    [filterActive, lessons],
  );
  const activeAccordionValues = useMemo(() => {
    if (!chapters || chapters.length === 0) return [];
    if (expandedAccordions === null) return [chapters[0].key];
    const validKeys = new Set(chapters.map((chapter) => chapter.key));
    return expandedAccordions.filter((key) => validKeys.has(key));
  }, [chapters, expandedAccordions]);
  const showMultiChapterToggle = Boolean(chapters && chapters.length > 1);
  const allChaptersOpen = Boolean(
    chapters && chapters.length > 0 && chapters.every((chapter) => activeAccordionValues.includes(chapter.key)),
  );
  const flatLessons = filterActive
    ? indexedLessons.filter(({ lesson }) => lesson.isFreePreview)
    : showAll ? indexedLessons : indexedLessons.slice(0, INITIAL_SHOW);
  const hasMore = !filterActive && !chapters && lessons.length > INITIAL_SHOW;

  const handleLockedLessonClick = (trigger: HTMLButtonElement) => {
    lockedTriggerRef.current = trigger;
    setShowModal(true);
  };

  const handleToggleAllChapters = () => {
    if (!chapters) return;
    setExpandedAccordions(allChaptersOpen ? [] : chapters.map((chapter) => chapter.key));
  };

  const toggleChapter = (key: string) => setOpenChapters((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const renderLesson = ({ lesson, index }: { lesson: Lesson; index: number }) => {
    const clock = formatLessonClock(lesson.videoDuration);
    const canOpen = Boolean(lesson.isFreePreview || isEnrolled);
    const rowContent = (
      <>
        {/* The name comes from this content, so the visible text stays inside it (WCAG 2.5.3). */}
        <span className="text-caption text-muted-foreground tabular-nums"><span className="sr-only">บทที่</span>{' '}{String(index + 1).padStart(2, '0')}</span>{' '}
        <span className="min-w-0 text-sm leading-6 font-medium wrap-anywhere sm:text-base">{lesson.title}</span>{' '}
        <span className="text-caption text-muted-foreground tabular-nums">{clock}</span>{' '}
        {lesson.isFreePreview ? (
          <Badge variant="green">ดูฟรี</Badge>
        ) : isEnrolled ? (
          <Badge variant="outline">เปิดบทเรียน</Badge>
        ) : (
          <span className="inline-flex text-muted-foreground"><Lock className="size-4" aria-hidden="true" /><span className="sr-only">ต้องลงทะเบียนเรียนก่อน</span></span>
        )}
      </>
    );
    const rowClassName = 'grid h-auto min-h-14 w-full grid-cols-[2rem_minmax(0,1fr)_auto_auto] items-center justify-normal gap-3 rounded-none px-5 py-3 text-left whitespace-normal focus-visible:ring-inset sm:px-6';
    return (
      <li key={lesson.id} value={index + 1}>
        {canOpen ? (
          <Button asChild variant="ghost" className={rowClassName}>
            <Link href={`/courses/${courseSlug}/learn/${lesson.id}`}>
              {rowContent}
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className={rowClassName}
            onClick={(event) => handleLockedLessonClick(event.currentTarget)}
          >
            {rowContent}
          </Button>
        )}
      </li>
    );
  };

  if (lessons.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><BookOpen aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>กำลังเตรียมเนื้อหา</EmptyTitle>
          <EmptyDescription>โปรดกลับมาตรวจสอบรายการบทเรียนอีกครั้ง</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div>
      {(freePreviewCount > 0 || showMultiChapterToggle) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {freePreviewCount > 0 && (
              <>
                <Toggle size="sm" variant="outline" pressed={filterActive} onPressedChange={setFreeOnly} aria-controls={listId}>
                  ดูเฉพาะ {freePreviewCount} บทฟรี
                </Toggle>
                <p className="text-caption text-muted-foreground" role="status">
                  {filterActive ? 'แสดงบทเรียนทดลองฟรีทั้งหมด' : 'เลือกดูบทเรียนทดลองก่อนลงทะเบียนเรียนได้'}
                </p>
              </>
            )}
          </div>
          {showMultiChapterToggle && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleToggleAllChapters}
              aria-expanded={allChaptersOpen}
              aria-controls={listId}
            >
              {allChaptersOpen ? 'ย่อทุกหมวด' : 'ขยายทุกหมวด'}
            </Button>
          )}
        </div>
      )}
      {chapters ? (
        <Accordion id={listId} type="multiple" value={activeAccordionValues} onValueChange={setExpandedAccordions} className="overflow-hidden rounded-2xl border bg-card">
          {chapters.map((chapter, chapterIndex) => {
            const expanded = openChapters.has(chapter.key);
            const hidden = chapter.items.length - CHAPTER_INITIAL_SHOW;
            const duration = formatCourseDuration(chapter.durationSeconds);
            return (
              <AccordionItem key={chapter.key} value={chapter.key} className="border-b last:border-b-0">
                <AccordionTrigger className="items-center gap-4 px-5 py-4 hover:no-underline sm:px-6">
                  <span
                    className={cn(
                      'grid size-10 shrink-0 place-items-center rounded-xl font-heading text-sm font-semibold tabular-nums',
                      chapter.isWorkshop ? 'bg-navy text-navy-foreground' : 'bg-secondary text-secondary-foreground',
                    )}
                    aria-hidden="true"
                  >
                    {String(chapterIndex + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
                    <span className="block font-heading text-base leading-6 font-semibold wrap-anywhere">{chapter.title ?? 'บทเรียนเริ่มต้น'}</span>
                    <span className="mt-0.5 block text-caption font-normal text-muted-foreground sm:mt-0 sm:shrink-0">
                      {chapter.items.length} บท{duration ? ` · ${duration}` : ''}
                    </span>
                  </span>
                </AccordionTrigger>
                <AccordionContent className="px-0 pb-3">
                  <ol className="divide-y border-t">
                    {(expanded ? chapter.items : chapter.items.slice(0, CHAPTER_INITIAL_SHOW)).map(renderLesson)}
                  </ol>
                  {hidden > 0 && (
                    <Button type="button" variant="secondary" size="sm" className="mx-5 mt-3 sm:mx-6" onClick={() => toggleChapter(chapter.key)} aria-expanded={expanded}>
                      {expanded ? 'ย่อหมวดนี้' : `ดูอีก ${hidden} บทในหมวดนี้`}
                    </Button>
                  )}
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      ) : (
        <ol id={listId} className="divide-y overflow-hidden rounded-2xl border bg-card">
          {flatLessons.map(renderLesson)}
        </ol>
      )}

      {hasMore && (
        <Button type="button" variant="outline" className="mt-4 w-full" onClick={() => setShowAll((current) => !current)} aria-expanded={showAll} aria-controls={listId}>
          {showAll ? 'ย่อรายการบทเรียน' : `ดูอีก ${lessons.length - INITIAL_SHOW} บทเรียน`}
        </Button>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} returnFocusRef={lockedTriggerRef} type="warning" title="ลงทะเบียนเรียนเพื่อเปิดบทนี้" buttonText="ยังไม่ตอนนี้" action={<Button asChild><a href="#course-action" onClick={() => setShowModal(false)}>ดูราคาและวิธีเข้าเรียน</a></Button>}>
        บทเรียนนี้เปิดสำหรับผู้เรียนที่ลงทะเบียนคอร์สแล้ว คุณสามารถดูบทเรียนทดลองที่เปิดให้ดูก่อนตัดสินใจได้
      </Modal>
    </div>
  );
}
