'use client';

import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  GitBranch,
  Maximize2,
  Minimize2,
  Moon,
  Presentation,
  Sun,
  Terminal,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { AdminErrorState, AdminLoadingState } from '@/components/admin/ui/AdminOperations';
import { Button } from '@/components/ui/button';
import {
  openTeachingSyncChannel,
  resolveSyncedSlideIndex,
} from '@/lib/courses/presenter-sync';
import {
  createEmptyTeachingGuide,
  type TeachingGuidePayload,
} from '@/lib/courses/teaching-guide';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';
import { cn } from '@/lib/utils';

interface LessonSlideDeckProps {
  lessonId: string;
}

interface SlideLessonMeta {
  id: string;
  title: string;
  courseId: string;
}

type DeckSlide =
  | {
      kind: 'cover';
      id: 'cover';
      lessonTitle: string;
      hook: string;
      gitBranch: string;
      stepCount: number;
    }
  | {
      kind: 'step';
      id: string;
      stepNumber: number;
      title: string;
      bullets: string[];
      command?: string;
      codeSnippet?: string;
      codeLanguage?: string;
    };

export default function LessonSlideDeck({ lessonId }: LessonSlideDeckProps) {
  const router = useRouter();
  const [lesson, setLesson] = useState<SlideLessonMeta | null>(null);
  const [guide, setGuide] = useState<TeachingGuidePayload>(() => createEmptyTeachingGuide(lessonId));
  const [activeIndex, setActiveIndex] = useState(0);
  const [darkTheme, setDarkTheme] = useState(true);
  const [hideHud, setHideHud] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const syncChannelRef = useRef<ReturnType<typeof openTeachingSyncChannel> | null>(null);

  const guideUrl = `/api/admin/lessons/${lessonId}/teaching-guide`;
  const { loading, error, reload } = useLoad(guideUrl, async (signal) => {
    const response = await fetch(guideUrl, { signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'โหลดสไลด์บทเรียนไม่สำเร็จ');
    if (data.lesson) setLesson(data.lesson as SlideLessonMeta);
    if (data.guide) setGuide(data.guide as TeachingGuidePayload);
  });
  const loadError = loadErrorMessage(error, 'โหลดสไลด์บทเรียนไม่สำเร็จ');

  const slides = useMemo<DeckSlide[]>(() => {
    if (!lesson) return [];
    const deck: DeckSlide[] = [
      {
        kind: 'cover',
        id: 'cover',
        lessonTitle: lesson.title,
        hook: guide.hook.trim(),
        gitBranch: guide.gitBranch.trim(),
        stepCount: guide.scriptSteps.length,
      },
    ];
    guide.scriptSteps.forEach((step, index) => {
      const bullets = step.talkingPoints
        .split('\n')
        .map((line) => line.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean);
      deck.push({
        kind: 'step',
        id: step.id,
        stepNumber: index + 1,
        title: step.title,
        bullets,
        command: step.command?.trim() || undefined,
        codeSnippet: step.codeSnippet?.trim() || undefined,
        codeLanguage: step.codeLanguage?.trim() || undefined,
      });
    });
    return deck;
  }, [guide.gitBranch, guide.hook, guide.scriptSteps, lesson]);

  const safeIndex = slides.length > 0 ? Math.min(activeIndex, slides.length - 1) : 0;
  const currentSlide = slides[safeIndex] ?? null;

  useEffect(() => {
    const channel = openTeachingSyncChannel((message) => {
      if (message.sender === 'slides') return;
      if (message.type === 'navigate-lesson' && message.lessonId !== lessonId) {
        router.push(`/admin/lessons/${message.lessonId}/slides`);
        return;
      }
      if (message.type === 'peer-ready' && message.lessonId === lessonId) {
        channel.post({ type: 'request-sync', lessonId, sender: 'slides' });
        return;
      }
      if (message.type === 'slide-change' && message.lessonId === lessonId) {
        const matchedIndex = resolveSyncedSlideIndex(slides, message.slideId);
        if (matchedIndex >= 0) setActiveIndex(matchedIndex);
      }
    });
    syncChannelRef.current = channel;
    channel.post({ type: 'request-sync', lessonId, sender: 'slides' });
    return () => {
      channel.close();
      syncChannelRef.current = null;
    };
  }, [lessonId, router, slides]);

  const goSlide = useCallback(
    (delta: -1 | 1) => {
      if (slides.length === 0) return;
      setActiveIndex((prev) => {
        const next = Math.max(0, Math.min(slides.length - 1, prev + delta));
        const target = slides[next];
        if (target) {
          syncChannelRef.current?.post({
            type: 'slide-change',
            lessonId,
            slideId: target.id,
            sender: 'slides',
          });
        }
        return next;
      });
    },
    [lessonId, slides],
  );

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore browser fullscreen denial
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'ArrowRight' ||
        event.key === 'ArrowDown' ||
        event.key === 'PageDown' ||
        event.key === ' '
      ) {
        event.preventDefault();
        goSlide(1);
      } else if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowUp' ||
        event.key === 'PageUp'
      ) {
        event.preventDefault();
        goSlide(-1);
      } else if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        setHideHud((prev) => !prev);
      } else if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        setDarkTheme((prev) => !prev);
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        void toggleFullscreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goSlide, toggleFullscreen]);

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background p-6">
        <AdminLoadingState title="กำลังเตรียมสไลด์บทเรียน" />
      </div>
    );
  }

  if (error || !lesson || !currentSlide) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background p-6">
        <AdminErrorState
          description={loadError || 'ไม่พบบทเรียน'}
          action={
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => void reload()}>
                ลองใหม่
              </Button>
              <Button asChild variant="outline">
                <Link href={`/admin/lessons/${lessonId}/edit`}>กลับไปหน้าแก้ไข</Link>
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  const progressPercent = slides.length > 1 ? Math.round((safeIndex / (slides.length - 1)) * 100) : 100;

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex flex-col overflow-hidden bg-background text-foreground',
        darkTheme && 'dark',
      )}
    >
      {/* Top Progress Hairline */}
      <div className="h-1 w-full bg-border">
        <div
          className="h-full bg-primary transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Clean Broadcast Slide Stage */}
      <main className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-8 py-10 sm:px-16 sm:py-12">
        <div className="mx-auto grid w-full max-w-5xl gap-8">
          {currentSlide.kind === 'cover' ? (
            <div className="grid gap-8">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-4 py-1 text-sm font-semibold text-link">
                  MilerDev
                </span>
                {currentSlide.gitBranch ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1 font-mono text-sm text-muted-foreground">
                    <GitBranch className="size-3.5" aria-hidden />
                    {currentSlide.gitBranch}
                  </span>
                ) : null}
                {currentSlide.stepCount > 0 ? (
                  <span className="text-sm text-muted-foreground">
                    {currentSlide.stepCount} ขั้นตอนหลัก
                  </span>
                ) : null}
              </div>

              <h1 className="text-4xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl lg:text-6xl">
                {currentSlide.lessonTitle}
              </h1>

              {currentSlide.hook ? (
                <div className="rounded-2xl border border-border bg-card p-6 text-lg leading-relaxed text-card-foreground sm:p-8 sm:text-2xl">
                  {currentSlide.hook}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="grid gap-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-lg font-bold text-primary-foreground">
                    {String(currentSlide.stepNumber).padStart(2, '0')}
                  </span>
                  <span className="truncate text-sm font-medium text-muted-foreground">
                    {lesson.title}
                  </span>
                </div>
                <span className="shrink-0 text-sm font-semibold text-link">MilerDev</span>
              </div>

              <h2 className="text-3xl font-bold leading-tight text-foreground sm:text-4xl lg:text-5xl">
                {currentSlide.title}
              </h2>

              {currentSlide.bullets.length > 0 ? (
                <div className="rounded-2xl border border-border bg-card p-6 text-card-foreground sm:p-8">
                  <ul className="grid gap-4 text-lg leading-relaxed sm:text-2xl">
                    {currentSlide.bullets.map((bullet, index) => (
                      <li key={index} className="flex items-start gap-4">
                        <span className="mt-3 size-2.5 shrink-0 rounded-full bg-primary" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {currentSlide.command ? (
                <div className="overflow-hidden rounded-2xl border border-border bg-card text-card-foreground">
                  <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-5 py-2.5 text-sm font-medium text-muted-foreground">
                    <Terminal className="size-4" aria-hidden />
                    Terminal
                  </div>
                  <pre className="overflow-x-auto p-5 font-mono text-base leading-relaxed sm:text-lg">
                    {currentSlide.command}
                  </pre>
                </div>
              ) : null}

              {currentSlide.codeSnippet ? (
                <div className="overflow-hidden rounded-2xl border border-border bg-card text-card-foreground">
                  <div className="border-b border-border bg-muted/60 px-5 py-2.5 font-mono text-sm font-medium text-muted-foreground">
                    {currentSlide.codeLanguage === 'prompt'
                      ? 'AI Prompt'
                      : currentSlide.codeLanguage || 'Code'}
                  </div>
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap p-5 font-mono text-sm leading-relaxed sm:text-base">
                    {currentSlide.codeSnippet}
                  </pre>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </main>

      {/* Minimal Bottom HUD (press H to hide completely while recording) */}
      {!hideHud ? (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card/90 px-4 py-2.5 text-xs text-muted-foreground sm:px-6">
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/lessons/${lessonId}/present`}>
                <Presentation className="size-3.5" aria-hidden />
                จอผู้สอน
              </Link>
            </Button>
            <span className="hidden sm:inline">
              คีย์ลัด: ←/→ เลื่อนสไลด์ · H ซ่อนแถบนี้ตอนอัด · F เต็มจอ · T สลับสี
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safeIndex === 0}
              onClick={() => goSlide(-1)}
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              ก่อนหน้า
            </Button>
            <span className="min-w-14 text-center font-mono text-sm font-semibold text-foreground">
              {safeIndex + 1} / {slides.length}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safeIndex >= slides.length - 1}
              onClick={() => goSlide(1)}
            >
              ถัดไป
              <ArrowRight className="size-3.5" aria-hidden />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => setDarkTheme((prev) => !prev)}
              aria-label="สลับโหมดสีสไลด์"
            >
              {darkTheme ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => void toggleFullscreen()}
              aria-label="สลับเต็มจอ"
            >
              {isFullscreen ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => setHideHud(true)}
              aria-label="ซ่อนแถบควบคุม (กด H เพื่อแสดง)"
            >
              <EyeOff className="size-4" aria-hidden />
            </Button>
          </div>
        </footer>
      ) : (
        <div className="fixed right-4 bottom-4 opacity-20 transition-opacity hover:opacity-100">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setHideHud(false)}
            aria-label="แสดงแถบควบคุม (H)"
          >
            <Eye className="size-4" aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}
