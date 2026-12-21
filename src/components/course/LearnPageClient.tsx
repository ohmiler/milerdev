'use client';

import MainContent from '@/components/layout/MainContent';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Award, Check, CircleCheck, FileText, Lock, Star } from 'lucide-react';
import BunnyPlayer from '@/components/video/BunnyPlayer';
import LearningCurriculum from './LearningCurriculum';
import LearningNavbar from './LearningNavbar';
import { showToast } from '@/components/ui/Toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { LearningCurriculumLesson } from '@/lib/learning/workspace';

interface CurrentLesson extends Omit<LearningCurriculumLesson, 'sectionId' | 'sectionTitle'> {
  videoUrl: string | null;
  content: string | null;
}

interface Course {
  id: string;
  title: string;
  slug: string;
}

interface LearnPageClientProps {
  course: Course;
  currentLesson: CurrentLesson;
  allLessons: LearningCurriculumLesson[];
  prevLesson: LearningCurriculumLesson | null;
  nextLesson: LearningCurriculumLesson | null;
  currentIndex: number;
  isEnrolled: boolean;
  canTrackProgress: boolean;
  completedLessonIds: string[];
  currentProgress: { completed: boolean; watchTimeSeconds: number };
}

const formatDuration = (seconds: number | null) => {
  if (!seconds || seconds <= 0) return null;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes} นาที ${remainingSeconds < 10 ? '0' : ''}${remainingSeconds} วินาที`;
};

const formatResumeTime = (seconds: number) => {
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(wholeSeconds / 60);
  const remainingSeconds = wholeSeconds % 60;
  return String(minutes).padStart(2, '0') + ':' + String(remainingSeconds).padStart(2, '0');
};

const NON_TEXT_LESSON_MEDIA = /<(?:img|hr)\b/i;

function hasVisibleLessonContent(html: string | null): boolean {
  if (!html || !html.trim()) return false;
  if (NON_TEXT_LESSON_MEDIA.test(html)) return true;
  const plain = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\u00a0/g, ' ')
    .trim();
  return plain.length > 0;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function createCodeCopyIcon(copied: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (copied) {
    const check = document.createElementNS(SVG_NS, 'path');
    check.setAttribute('d', 'M20 6 9 17l-5-5');
    svg.appendChild(check);
    return svg;
  }

  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('width', '14');
  rect.setAttribute('height', '14');
  rect.setAttribute('x', '8');
  rect.setAttribute('y', '8');
  rect.setAttribute('rx', '2');
  rect.setAttribute('ry', '2');
  const frame = document.createElementNS(SVG_NS, 'path');
  frame.setAttribute('d', 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2');
  svg.appendChild(rect);
  svg.appendChild(frame);
  return svg;
}

export default function LearnPageClient({
  course,
  currentLesson,
  allLessons,
  prevLesson,
  nextLesson,
  currentIndex,
  isEnrolled,
  canTrackProgress,
  completedLessonIds: initialCompletedIds,
  currentProgress,
}: LearnPageClientProps) {
  const router = useRouter();
  const [mobileCurriculumOpen, setMobileCurriculumOpen] = useState(false);
  const [curriculumCollapsed, setCurriculumCollapsed] = useState(false);
  const [lessonSearch, setLessonSearch] = useState('');
  const [lockedLesson, setLockedLesson] = useState<LearningCurriculumLesson | null>(null);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set(initialCompletedIds));
  const [completionSaveState, setCompletionSaveState] = useState<'idle' | 'pending' | 'saved' | 'failed'>(
    currentProgress.completed ? 'saved' : 'idle',
  );
  const [watchSyncFailed, setWatchSyncFailed] = useState(false);
  const [resumedAtSeconds, setResumedAtSeconds] = useState<number | null>(null);
  const [codeCopyAnnouncement, setCodeCopyAnnouncement] = useState('');
  const completionRequestedRef = useRef(currentProgress.completed);
  const watchSyncPendingRef = useRef(false);
  const watchTimeRef = useRef(currentProgress.watchTimeSeconds);
  const lastSyncRef = useRef(currentProgress.watchTimeSeconds);
  const isPlayingRef = useRef(false);
  const mobileCurriculumTriggerRef = useRef<HTMLElement | null>(null);
  const lockedLessonTriggerRef = useRef<HTMLElement | null>(null);
  const lessonContentRef = useRef<HTMLDivElement | null>(null);

  const completedCount = completedIds.size;
  const totalCount = allLessons.length;
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const isCurrentCompleted = completedIds.has(currentLesson.id);
  const isReviewMode = isEnrolled && totalCount > 0 && completedCount === totalCount;
  // Lesson HTML is sanitized and syntax-highlighted server-side in getLearningWorkspaceProjection.
  const hasContent = hasVisibleLessonContent(currentLesson.content);
  const renderedContent = hasContent ? currentLesson.content : null;
  const hideVideoForOverlay = mobileCurriculumOpen || Boolean(lockedLesson);
  const duration = formatDuration(currentLesson.videoDuration);
  const currentSectionTitle = allLessons[currentIndex]?.sectionTitle ?? null;
  // One primary action per screen: until this lesson is saved as finished, the completion button is primary
  // and moving on without saving is the outlined one.
  const nextIsPrimary = isEnrolled && isCurrentCompleted;
  const nextLabel = isEnrolled && !isCurrentCompleted ? 'ข้ามไปบทถัดไป' : 'บทถัดไป';
  const statusHeading = completionSaveState === 'pending'
    ? 'กำลังบันทึกบทเรียน…'
    : completionSaveState === 'failed'
      ? 'ยังบันทึกบทนี้ไม่ได้'
      : isReviewMode
        ? 'เรียนครบแล้ว · กำลังทบทวน'
        : isCurrentCompleted
          ? 'เรียนจบบทนี้แล้ว'
          : isEnrolled
            ? 'เรียนตามจังหวะของคุณ'
            : 'บทเรียนทดลอง';
  const statusDescription = completionSaveState === 'pending'
    ? 'รอระบบยืนยันก่อนปิดหน้าหรือเปลี่ยนบทเรียน'
    : completionSaveState === 'failed'
      ? 'ยังไม่มีการยืนยันว่าเรียนจบ กดลองบันทึกอีกครั้งได้'
      : isCurrentCompleted
        ? 'คุณกลับมาทบทวนบทนี้ได้เสมอ'
        : isEnrolled
          ? nextLesson ? 'เรียนเนื้อหาครบแล้ว กดปุ่มนี้เพื่อบันทึกและไปบทถัดไป' : 'เรียนเนื้อหาครบแล้ว กดปุ่มนี้เพื่อบันทึกว่าเรียนจบคอร์ส'
          : `ปลดล็อกครบทั้ง ${totalCount} บทเรียน พร้อมบันทึกความคืบหน้าและรับใบรับรองหลังลงทะเบียน`;

  const syncWatchTime = useCallback(async (options?: { keepalive?: boolean }) => {
    if (!canTrackProgress || watchSyncPendingRef.current) return false;
    const currentWatchTime = Math.floor(watchTimeRef.current);
    if (currentWatchTime <= lastSyncRef.current) return true;
    watchSyncPendingRef.current = true;

    try {
      const response = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lessonId: currentLesson.id,
          watchTimeSeconds: currentWatchTime,
        }),
        keepalive: options?.keepalive ?? false,
      });
      if (!response.ok) throw new Error('Unable to save watch position');
      lastSyncRef.current = currentWatchTime;
      setWatchSyncFailed(false);
      return true;
    } catch {
      setWatchSyncFailed(true);
      return false;
    } finally {
      watchSyncPendingRef.current = false;
    }
  }, [canTrackProgress, currentLesson.id]);

  useEffect(() => {
    if (!canTrackProgress) return;
    const syncInterval = window.setInterval(() => {
      if (isPlayingRef.current && watchTimeRef.current > lastSyncRef.current) {
        void syncWatchTime();
      }
    }, 30_000);

    const flushOnLeave = () => {
      if (watchTimeRef.current > lastSyncRef.current) {
        void syncWatchTime({ keepalive: true });
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushOnLeave();
      }
    };

    window.addEventListener('pagehide', flushOnLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(syncInterval);
      window.removeEventListener('pagehide', flushOnLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (watchTimeRef.current > lastSyncRef.current) void syncWatchTime({ keepalive: true });
    };
  }, [canTrackProgress, syncWatchTime]);

  // Moving to another lesson, or new saved progress for this one, starts the lesson's state over.
  const progressKey = `${currentLesson.id}:${currentProgress.completed}:${currentProgress.watchTimeSeconds}`;
  const [shownProgressKey, setShownProgressKey] = useState(progressKey);
  if (shownProgressKey !== progressKey) {
    setShownProgressKey(progressKey);
    setCompletionSaveState(currentProgress.completed ? 'saved' : 'idle');
    setWatchSyncFailed(false);
    setResumedAtSeconds(null);
    setLockedLesson(null);
  }

  useEffect(() => {
    watchTimeRef.current = currentProgress.watchTimeSeconds;
    lastSyncRef.current = currentProgress.watchTimeSeconds;
    isPlayingRef.current = false;
    watchSyncPendingRef.current = false;
    completionRequestedRef.current = currentProgress.completed;
  }, [currentLesson.id, currentProgress.completed, currentProgress.watchTimeSeconds]);

  const completeCurrentLesson = useCallback(async () => {
    if (!isEnrolled || !canTrackProgress || completionRequestedRef.current) return false;

    completionRequestedRef.current = true;
    setCompletionSaveState('pending');
    try {
      const response = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lessonId: currentLesson.id,
          completed: true,
          watchTimeSeconds: Math.floor(watchTimeRef.current) || undefined,
        }),
      });
      if (!response.ok) throw new Error('Unable to save lesson progress');

      const nextCompletedCount = completedCount + 1;
      setCompletedIds((current) => new Set(current).add(currentLesson.id));
      setCompletionSaveState('saved');
      setWatchSyncFailed(false);
      showToast(
        nextCompletedCount === totalCount ? 'เรียนครบทุกบทแล้ว พร้อมกลับมาทบทวนได้ทุกเมื่อ' : 'บันทึกว่าเรียนจบบทนี้แล้ว',
        'success',
      );
      return true;
    } catch {
      completionRequestedRef.current = false;
      setCompletionSaveState('failed');
      showToast('บันทึกความคืบหน้าไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
      return false;
    }
  }, [canTrackProgress, completedCount, currentLesson.id, isEnrolled, totalCount]);

  const nextLessonHref = nextLesson ? `/courses/${course.slug}/learn/${nextLesson.id}` : null;
  // Moves on only after the completion is saved; a failed save keeps the learner here to retry.
  const completeAndContinue = useCallback(async () => {
    if (await completeCurrentLesson() && nextLessonHref) router.push(nextLessonHref);
  }, [completeCurrentLesson, nextLessonHref, router]);

  const handleTimeUpdate = useCallback((currentTime: number) => {
    watchTimeRef.current = currentTime;
  }, []);

  const handlePlay = useCallback(() => {
    isPlayingRef.current = true;
  }, []);

  const handlePause = useCallback(() => {
    isPlayingRef.current = false;
    void syncWatchTime();
  }, [syncWatchTime]);

  const handleEnded = useCallback(() => {
    isPlayingRef.current = false;
    if (completionRequestedRef.current) {
      void syncWatchTime();
      return;
    }
    void completeCurrentLesson();
  }, [completeCurrentLesson, syncWatchTime]);

  const openLockedDialog = useCallback((lessonId: string) => {
    const lesson = allLessons.find((item) => item.id === lessonId);
    if (!lesson) return;
    lockedLessonTriggerRef.current = mobileCurriculumOpen ? mobileCurriculumTriggerRef.current : document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setMobileCurriculumOpen(false);
    setLockedLesson(lesson);
  }, [allLessons, mobileCurriculumOpen]);

  const openMobileCurriculum = useCallback((returnFocus: HTMLElement | null) => {
    mobileCurriculumTriggerRef.current = returnFocus;
    setMobileCurriculumOpen(true);
  }, []);

  // Modifier shortcut (Ctrl+B / Cmd+B) toggles the desktop rail at lg+ or the mobile sheet below lg without violating WCAG 2.1.4.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'b') return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) {
        return;
      }
      event.preventDefault();
      const isBelowLg = typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 1023.98px)').matches
        : window.innerWidth < 1024;
      if (isBelowLg) {
        setMobileCurriculumOpen((current) => {
          if (!current && document.activeElement instanceof HTMLElement) {
            mobileCurriculumTriggerRef.current = document.activeElement;
          }
          return !current;
        });
        return;
      }
      setCurriculumCollapsed((current) => !current);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Bind copy-code handlers on server-wrapped <pre> code blocks in place (avoiding DOM moves that reset LCP),
  // with a client fallback if raw <pre> markup was passed directly.
  useEffect(() => {
    const container = lessonContentRef.current;
    if (!container || !renderedContent) return;

    const cleanups: Array<() => void> = [];
    const codeBlocks = Array.from(container.querySelectorAll('pre'));

    for (const pre of codeBlocks) {
      const language = pre.getAttribute('data-language')?.trim();
      const existingWrapper = pre.parentElement?.classList.contains('lesson-code-block')
        ? pre.parentElement
        : null;
      const existingButton = existingWrapper?.querySelector<HTMLButtonElement>('button[data-copy-code]') ?? null;

      let button: HTMLButtonElement;
      let iconEl: Element;
      let labelEl: HTMLSpanElement;
      let createdWrapper: HTMLDivElement | null = null;

      if (existingButton) {
        button = existingButton;
        const foundSvg = button.querySelector('svg');
        if (foundSvg) {
          iconEl = foundSvg;
        } else {
          iconEl = createCodeCopyIcon(false);
          button.prepend(iconEl);
        }
        const foundLabel = button.querySelector('span');
        if (foundLabel) {
          labelEl = foundLabel;
        } else {
          labelEl = document.createElement('span');
          labelEl.textContent = 'คัดลอกโค้ด';
          button.appendChild(labelEl);
        }
      } else {
        const wrapper = document.createElement('div');
        wrapper.className = 'lesson-code-block';

        const toolbar = document.createElement('div');
        toolbar.className = 'lesson-code-toolbar';

        if (language) {
          const langBadge = document.createElement('span');
          langBadge.className = 'lesson-code-lang';
          langBadge.textContent = language;
          toolbar.appendChild(langBadge);
        }

        button = document.createElement('button');
        button.type = 'button';
        button.className = 'lesson-code-copy';
        button.dataset.copyCode = '';

        iconEl = createCodeCopyIcon(false);
        labelEl = document.createElement('span');
        labelEl.textContent = 'คัดลอกโค้ด';
        button.appendChild(iconEl);
        button.appendChild(labelEl);
        toolbar.appendChild(button);

        pre.parentNode?.insertBefore(wrapper, pre);
        wrapper.appendChild(toolbar);
        wrapper.appendChild(pre);
        createdWrapper = wrapper;
      }

      let resetTimer: number | null = null;
      const setCopiedState = (copied: boolean) => {
        const nextIcon = createCodeCopyIcon(copied);
        iconEl.replaceWith(nextIcon);
        iconEl = nextIcon;
        labelEl.textContent = copied ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด';
        if (copied) {
          button.setAttribute('data-copied', 'true');
        } else {
          button.removeAttribute('data-copied');
        }
      };

      const handleCopy = async () => {
        const codeText = pre.querySelector('code')?.textContent ?? pre.textContent ?? '';
        try {
          if (!navigator.clipboard?.writeText) {
            throw new Error('Clipboard API unavailable');
          }
          await navigator.clipboard.writeText(codeText);
          setCopiedState(true);
          setCodeCopyAnnouncement('คัดลอกโค้ดแล้ว');
          if (resetTimer !== null) window.clearTimeout(resetTimer);
          resetTimer = window.setTimeout(() => {
            setCopiedState(false);
            setCodeCopyAnnouncement('');
            resetTimer = null;
          }, 2000);
        } catch {
          showToast('คัดลอกโค้ดไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
        }
      };

      button.addEventListener('click', handleCopy);
      pre.setAttribute('data-code-enhanced', 'true');
      pre.setAttribute('tabindex', '0');
      pre.setAttribute('role', 'region');
      pre.setAttribute('aria-label', language ? `บล็อกโค้ด ${language}` : 'บล็อกโค้ด');

      cleanups.push(() => {
        if (resetTimer !== null) window.clearTimeout(resetTimer);
        button.removeEventListener('click', handleCopy);
        if (createdWrapper?.parentNode) {
          pre.removeAttribute('data-code-enhanced');
          pre.removeAttribute('tabindex');
          pre.removeAttribute('role');
          pre.removeAttribute('aria-label');
          createdWrapper.parentNode.insertBefore(pre, createdWrapper);
          createdWrapper.remove();
        }
      });
    }

    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [renderedContent]);

  const curriculum = (
    <LearningCurriculum
      courseSlug={course.slug}
      courseTitle={course.title}
      lessons={allLessons}
      currentLessonId={currentLesson.id}
      isEnrolled={isEnrolled}
      completedLessonIds={completedIds}
      completedCount={completedCount}
      progressPercent={progressPercent}
      searchQuery={lessonSearch}
      onSearchChange={setLessonSearch}
      onLockedClick={openLockedDialog}
    />
  );

  return (
    <>
    <div className="min-h-screen bg-muted text-foreground" data-theme="light" data-surface="learning">
      <LearningNavbar
        courseSlug={course.slug}
        courseTitle={course.title}
        lessonTitle={currentLesson.title}
        currentIndex={currentIndex}
        totalCount={totalCount}
        progressPercent={progressPercent}
        isEnrolled={isEnrolled}
        sidebarCollapsed={curriculumCollapsed}
        onToggleSidebar={() => setCurriculumCollapsed((current) => !current)}
        onOpenSidebar={openMobileCurriculum}
      />

      <div className={cn('grid min-h-[calc(100dvh-4rem)]', !curriculumCollapsed && 'lg:grid-cols-[22.5rem_minmax(0,1fr)]')}>
        <MainContent className="min-w-0 px-4 py-6 sm:px-6 lg:order-2 lg:px-8 lg:py-10">
          <div className={cn('w-full max-w-6xl', curriculumCollapsed ? 'mx-auto' : 'mx-auto min-[1800px]:-translate-x-20 min-[2400px]:-translate-x-40')}>
            <header className="mb-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="tabular-nums">บทที่ {currentIndex + 1} จาก {totalCount}</Badge>
                {!isEnrolled && <Badge variant="outline">บทเรียนทดลอง</Badge>}
                {duration && <span className="text-sm text-muted-foreground tabular-nums">{duration}</span>}
              </div>
              <h1 className="mt-3 max-w-4xl font-heading text-2xl font-semibold text-balance sm:text-3xl lg:text-4xl">{currentLesson.title}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {course.title}
                {currentSectionTitle ? ` · ${currentSectionTitle}` : null}
              </p>
            </header>

            {currentLesson.videoUrl && (
              <>
                <div
                  data-learning-video-frame
                  className={cn(
                    'relative aspect-video overflow-hidden rounded-2xl bg-navy shadow-[var(--academy-shadow-card)] ring-1 ring-border/80 [&_iframe]:h-full [&_iframe]:w-full',
                    hideVideoForOverlay && 'pointer-events-none',
                  )}
                >
                  <BunnyPlayer
                    videoId={currentLesson.videoUrl}
                    lessonTitle={currentLesson.title}
                    resumeAtSeconds={currentProgress.watchTimeSeconds}
                    onTimeUpdate={handleTimeUpdate}
                    onPlay={handlePlay}
                    onPause={handlePause}
                    onEnded={handleEnded}
                    onResume={setResumedAtSeconds}
                    onRetry={() => { router.refresh(); }}
                  />
                </div>
                {resumedAtSeconds !== null && (
                  <p role="status" aria-live="polite" className="mt-3 text-sm text-muted-foreground tabular-nums">
                    กลับมาเรียนต่อที่ {formatResumeTime(resumedAtSeconds)}
                  </p>
                )}
              </>
            )}

            {watchSyncFailed && canTrackProgress && (
              <Alert className="mt-4">
                <AlertTitle>ยังบันทึกตำแหน่งล่าสุดไม่ได้</AlertTitle>
                <AlertDescription>
                  <p>การเล่นวิดีโอยังดำเนินต่อได้ และคุณลองบันทึกตำแหน่งอีกครั้งได้</p>
                  <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void syncWatchTime()}>
                    ลองบันทึกตำแหน่งอีกครั้ง
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {renderedContent && (
              <section className="mt-6" aria-labelledby="lesson-content-title">
                <Card className="border-border/80 shadow-[var(--shadow-sm)]">
                  <CardHeader className="border-b border-border/60 pb-4">
                    <CardTitle className="text-lg font-semibold">
                      <h2 id="lesson-content-title">เนื้อหาบทเรียน</h2>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-5">
                    <span className="sr-only" role="status" aria-live="polite">{codeCopyAnnouncement}</span>
                    <div ref={lessonContentRef} className="lesson-content" dangerouslySetInnerHTML={{ __html: renderedContent }} />
                  </CardContent>
                </Card>
              </section>
            )}

            {!currentLesson.videoUrl && !hasContent && (
              <section className="mt-6" aria-label="ไม่มีเนื้อหาบทเรียน">
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><FileText aria-hidden="true" /></EmptyMedia>
                    <EmptyTitle>บทเรียนนี้ยังไม่มีเนื้อหา</EmptyTitle>
                    <EmptyDescription>คุณยังสามารถเลือกบทก่อนหน้าหรือบทถัดไปได้</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </section>
            )}

            {/* Completion sits after the content, where the learner finishes reading or watching. */}
            <section className="mt-8 flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-[var(--shadow-sm)] sm:flex-row sm:items-center sm:justify-between sm:p-5" aria-label="สถานะบทเรียน">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-full',
                    isCurrentCompleted
                      ? 'bg-success-muted text-success'
                      : 'bg-secondary text-link',
                  )}
                  aria-hidden="true"
                >
                  {isCurrentCompleted ? <CircleCheck className="size-5" /> : <FileText className="size-5" />}
                </span>
                <div role="status" aria-live="polite">
                  <h2 className="font-heading text-base font-semibold">{statusHeading}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{statusDescription}</p>
                </div>
              </div>
              {!isEnrolled && (
                <Button asChild>
                  <Link href={`/courses/${course.slug}#course-action`}>ดูราคาและวิธีเข้าเรียน</Link>
                </Button>
              )}
              {isEnrolled && !isCurrentCompleted && (
                <Button
                  type="button"
                  className="h-auto min-h-11 whitespace-normal"
                  onClick={() => void (nextLessonHref ? completeAndContinue() : completeCurrentLesson())}
                  disabled={completionSaveState === 'pending'}
                >
                  {completionSaveState === 'pending'
                    ? <Spinner data-icon="inline-start" aria-hidden="true" />
                    : <Check data-icon="inline-start" aria-hidden="true" />}
                  {completionSaveState === 'pending'
                    ? 'กำลังบันทึก...'
                    : completionSaveState === 'failed'
                      ? 'ลองบันทึกอีกครั้ง'
                      : nextLessonHref ? 'เรียนจบ แล้วไปบทถัดไป' : 'เรียนจบบทสุดท้าย'}
                  {completionSaveState !== 'pending' && nextLessonHref ? <ArrowRight data-icon="inline-end" aria-hidden="true" /> : null}
                </Button>
              )}
              {isReviewMode && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal">
                    <Link href="/dashboard/certificates"><Award data-icon="inline-start" aria-hidden="true" />ดูใบรับรอง</Link>
                  </Button>
                  <Button asChild variant="ghost" className="h-auto min-h-11 whitespace-normal">
                    <Link href={`/courses/${course.slug}#course-reviews`}><Star data-icon="inline-start" aria-hidden="true" />เขียนรีวิวคอร์สนี้</Link>
                  </Button>
                </div>
              )}
            </section>

            <nav className="mt-8 grid grid-cols-1 gap-3 border-t border-border/80 pt-6 sm:grid-cols-2" aria-label="เปลี่ยนบทเรียน">
              {prevLesson && (isEnrolled || prevLesson.isFreePreview) ? (
                <Button asChild variant="outline" className="h-auto min-h-14 min-w-0 max-w-full justify-start border-border/80 bg-card px-4 py-3 hover:border-link/40 hover:bg-card hover:shadow-[var(--shadow-sm)]">
                  <Link href={`/courses/${course.slug}/learn/${prevLesson.id}`}>
                    <ArrowLeft data-icon="inline-start" aria-hidden="true" />
                    <span className="min-w-0 text-left"><small className="block text-caption font-normal text-muted-foreground">บทก่อนหน้า</small><strong className="block truncate text-sm font-semibold">{prevLesson.title}</strong></span>
                  </Link>
                </Button>
              ) : prevLesson ? (
                <Button type="button" variant="outline" className="h-auto min-h-14 min-w-0 max-w-full justify-start border-border/80 bg-card px-4 py-3 text-muted-foreground hover:border-link/40 hover:bg-card" onClick={() => openLockedDialog(prevLesson.id)}>
                  <Lock data-icon="inline-start" aria-hidden="true" />
                  <span className="min-w-0 text-left"><small className="block text-caption font-normal text-muted-foreground">บทก่อนหน้า</small><strong className="block truncate text-sm font-semibold">{prevLesson.title}</strong></span>
                </Button>
              ) : <span className="hidden sm:block" />}

              {nextLesson && (isEnrolled || nextLesson.isFreePreview) ? (
                <Button asChild variant={nextIsPrimary ? 'default' : 'outline'} className={cn('h-auto min-h-14 min-w-0 max-w-full justify-end px-4 py-3', !nextIsPrimary && 'border-border/80 bg-card hover:border-link/40 hover:bg-card hover:shadow-[var(--shadow-sm)]')}>
                  <Link href={`/courses/${course.slug}/learn/${nextLesson.id}`}>
                    <span className="min-w-0 text-right"><small className={cn('block text-caption font-normal', nextIsPrimary ? 'text-primary-foreground/75' : 'text-muted-foreground')}>{nextLabel}</small><strong className="block truncate text-sm font-semibold">{nextLesson.title}</strong></span>
                    <ArrowRight data-icon="inline-end" aria-hidden="true" />
                  </Link>
                </Button>
              ) : nextLesson ? (
                <Button type="button" variant="secondary" className="h-auto min-h-14 min-w-0 max-w-full justify-end border border-border/80 px-4 py-3 hover:border-link/40" onClick={() => openLockedDialog(nextLesson.id)}>
                  <span className="min-w-0 text-right"><small className="block text-caption font-normal text-muted-foreground">บทถัดไป</small><strong className="block truncate text-sm font-semibold">{nextLesson.title}</strong></span>
                  <Lock data-icon="inline-end" aria-hidden="true" />
                </Button>
              ) : <span />}
            </nav>
          </div>
        </MainContent>

        {!curriculumCollapsed && (
          <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] min-h-0 border-r border-border/80 bg-background lg:order-1 lg:block" aria-label="ลำดับบทเรียน">
            {curriculum}
          </aside>
        )}
      </div>

      <Sheet open={mobileCurriculumOpen} onOpenChange={setMobileCurriculumOpen}>
        <SheetContent
          side="left"
          className="w-[min(92vw,25rem)]! p-0 sm:max-w-[25rem]!"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const sheet = event.currentTarget as HTMLElement | null;
            const target = sheet?.querySelector<HTMLElement>('[aria-current="page"], [data-slot="sheet-close"]');
            target?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (!mobileCurriculumTriggerRef.current) return;
            event.preventDefault();
            mobileCurriculumTriggerRef.current.focus();
            mobileCurriculumTriggerRef.current = null;
          }}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>ลำดับบทเรียน</SheetTitle>
            <SheetDescription>ค้นหาและเลือกบทเรียนในคอร์สนี้</SheetDescription>
          </SheetHeader>
          {curriculum}
        </SheetContent>
      </Sheet>

      <AlertDialog open={Boolean(lockedLesson)} onOpenChange={(open) => { if (!open) setLockedLesson(null); }}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            if (!lockedLessonTriggerRef.current) return;
            event.preventDefault();
            lockedLessonTriggerRef.current.focus();
            lockedLessonTriggerRef.current = null;
          }}
        >
          <AlertDialogHeader>
            <AlertDialogMedia><Lock className="size-7 text-primary" aria-hidden="true" /></AlertDialogMedia>
            <AlertDialogTitle>ลงทะเบียนเรียนเพื่อเปิดบทนี้</AlertDialogTitle>
            <AlertDialogDescription>
              บทเรียน “{lockedLesson?.title}” เป็นเนื้อหาสำหรับผู้เรียนในคอร์ส ดูรายละเอียดและลงทะเบียนเรียนได้จากหน้าคอร์ส
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ไว้ก่อน</AlertDialogCancel>
            <Button asChild><Link href={`/courses/${course.slug}#course-action`}>ดูราคาและวิธีเข้าเรียน</Link></Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </>
  );
}
