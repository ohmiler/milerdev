'use client';

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Code2,
  GitBranch,
  Keyboard,
  Link2,
  Monitor,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sun,
  Terminal,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { AdminErrorState, AdminLoadingState } from '@/components/admin/ui/AdminOperations';
import SkipToMainContent from '@/components/layout/SkipToMainContent';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { showToast } from '@/components/ui/Toast';
import { MAIN_CONTENT_ID } from '@/lib/navigation-model';
import {
  openTeachingSyncChannel,
  resolveSyncedSlideIndex,
} from '@/lib/courses/presenter-sync';
import {
  createEmptyTeachingGuide,
  formatMarkersExportText,
  formatMarkerTimestamp,
  LESSON_PRODUCTION_STATUS_META,
  RECORDING_MARKER_META,
  type RecordingMarker,
  type TeachingGuidePayload,
} from '@/lib/courses/teaching-guide';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';
import { cn } from '@/lib/utils';

interface LessonPresenterStudioProps {
  lessonId: string;
}

interface PresenterLessonMeta {
  id: string;
  title: string;
  courseId: string;
}

interface LessonNavigationMeta {
  position: number | null;
  total: number;
  prevLesson: { id: string; title: string } | null;
  nextLesson: { id: string; title: string } | null;
}

type SlideItem =
  | { kind: 'hook'; id: 'hook'; title: string; body: string }
  | {
      kind: 'step';
      id: string;
      index: number;
      title: string;
      slidePoints?: string;
      talkingPoints: string;
      screenCue?: string;
      command?: string;
      codeSnippet?: string;
      codeLanguage?: string;
    };

export default function LessonPresenterStudio({ lessonId }: LessonPresenterStudioProps) {
  const router = useRouter();
  const [lesson, setLesson] = useState<PresenterLessonMeta | null>(null);
  const [navigation, setNavigation] = useState<LessonNavigationMeta | null>(null);
  const [guide, setGuide] = useState<TeachingGuidePayload>(() => createEmptyTeachingGuide(lessonId));
  const [activeIndex, setActiveIndex] = useState(0);
  const [completedIds, setCompletedIds] = useState<Record<string, boolean>>({});
  const [checkedChecklist, setCheckedChecklist] = useState<Record<number, boolean>>({});
  const [slidePeerConnected, setSlidePeerConnected] = useState(false);
  const [showCodeOnSlide, setShowCodeOnSlide] = useState(false);
  const [darkTheme, setDarkTheme] = useState(false);
  const [fontScale, setFontScale] = useState<number>(1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [shortcutsEnabled, setShortcutsEnabled] = useState(true);
  const [markerNote, setMarkerNote] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const syncChannelRef = useRef<ReturnType<typeof openTeachingSyncChannel> | null>(null);

  const guideUrl = `/api/admin/lessons/${lessonId}/teaching-guide`;
  const { loading, error, reload } = useLoad(guideUrl, async (signal) => {
    const response = await fetch(guideUrl, { signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'โหลดจอช่วยสอนไม่สำเร็จ');
    if (data.lesson) setLesson(data.lesson as PresenterLessonMeta);
    if (data.guide) setGuide(data.guide as TeachingGuidePayload);
    if (data.navigation) setNavigation(data.navigation as LessonNavigationMeta);
  });
  const loadError = loadErrorMessage(error, 'โหลดจอช่วยสอนไม่สำเร็จ');

  const slides = useMemo<SlideItem[]>(() => {
    const items: SlideItem[] = [];
    if (guide.hook.trim()) {
      items.push({ kind: 'hook', id: 'hook', title: 'Hook เปิดคลิป', body: guide.hook.trim() });
    }
    guide.scriptSteps.forEach((step, index) => {
      items.push({
        kind: 'step',
        id: step.id,
        index: index + 1,
        title: step.title,
        slidePoints: step.slidePoints,
        talkingPoints: step.talkingPoints,
        screenCue: step.screenCue,
        command: step.command,
        codeSnippet: step.codeSnippet,
        codeLanguage: step.codeLanguage,
      });
    });
    return items;
  }, [guide.hook, guide.scriptSteps]);

  const safeIndex = slides.length > 0 ? Math.min(activeIndex, slides.length - 1) : 0;
  const activeSlide = slides[safeIndex] ?? null;
  const activeSlideIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeSlideIdRef.current = activeSlide?.id ?? null;
  }, [activeSlide?.id]);

  useEffect(() => {
    const channel = openTeachingSyncChannel((message) => {
      if (message.sender === 'presenter') return;
      if (message.type === 'peer-ready' || message.type === 'request-sync') {
        setSlidePeerConnected(true);
        if (message.lessonId === lessonId && activeSlideIdRef.current) {
          channel.post({
            type: 'slide-change',
            lessonId,
            slideId: activeSlideIdRef.current,
            sender: 'presenter',
          });
        }
        return;
      }
      if (message.type === 'slide-change' && message.lessonId === lessonId) {
        setSlidePeerConnected(true);
        const matchedIndex = resolveSyncedSlideIndex(slides, message.slideId);
        if (matchedIndex >= 0) setActiveIndex(matchedIndex);
        return;
      }
      if (message.type === 'toggle-code' && message.lessonId === lessonId) {
        setShowCodeOnSlide(message.visible);
      }
    });
    syncChannelRef.current = channel;
    channel.post({ type: 'peer-ready', lessonId, sender: 'presenter' });
    return () => {
      channel.close();
      syncChannelRef.current = null;
    };
  }, [lessonId, slides]);

  const selectSlide = useCallback(
    (nextIndex: number) => {
      setActiveIndex(nextIndex);
      const targetSlide = slides[nextIndex];
      if (targetSlide) {
        syncChannelRef.current?.post({
          type: 'slide-change',
          lessonId,
          slideId: targetSlide.id,
          sender: 'presenter',
        });
      }
    },
    [lessonId, slides],
  );

  const navigateToLesson = useCallback(
    (targetLessonId: string) => {
      syncChannelRef.current?.post({
        type: 'navigate-lesson',
        lessonId: targetLessonId,
        sender: 'presenter',
      });
      router.push(`/admin/lessons/${targetLessonId}/present`);
    },
    [router],
  );

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning]);

  const copyText = useCallback(async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMessage, 'success');
    } catch {
      showToast('คัดลอกไม่สำเร็จ', 'error');
    }
  }, []);

  const addMarker = useCallback(
    (kind: RecordingMarker['kind'], customNote?: string) => {
      const marker: RecordingMarker = {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timeSeconds: elapsedSeconds,
        kind,
        note: customNote?.trim() || undefined,
      };
      setGuide((prev) => ({
        ...prev,
        recordingMarkers: [...prev.recordingMarkers, marker],
      }));
      showToast(`จดจุดตัดต่อ ${formatMarkerTimestamp(elapsedSeconds)} [${RECORDING_MARKER_META[kind].label}]`, 'info');
    },
    [elapsedSeconds],
  );

  const persistGuide = useCallback(
    async (nextGuide: TeachingGuidePayload, successLabel: string) => {
      if (savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      try {
        const response = await fetch(guideUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productionStatus: nextGuide.productionStatus,
            targetDurationMinutes: nextGuide.targetDurationMinutes,
            gitBranch: nextGuide.gitBranch,
            hook: nextGuide.hook,
            scriptSteps: nextGuide.scriptSteps,
            preRecordChecklist: nextGuide.preRecordChecklist,
            recordingMarkers: nextGuide.recordingMarkers,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'บันทึกไม่สำเร็จ');
        if (data.guide) setGuide(data.guide as TeachingGuidePayload);
        showToast(successLabel, 'success');
      } catch (caughtError) {
        showToast(caughtError instanceof Error ? caughtError.message : 'บันทึกไม่สำเร็จ', 'error');
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [guideUrl],
  );

  const goStep = useCallback(
    (delta: -1 | 1) => {
      if (slides.length === 0) return;
      setActiveIndex((prev) => {
        const next = Math.max(0, Math.min(slides.length - 1, prev + delta));
        if (delta > 0 && slides[prev]) {
          setCompletedIds((done) => ({ ...done, [slides[prev].id]: true }));
        }
        const targetSlide = slides[next];
        if (targetSlide) {
          syncChannelRef.current?.post({
            type: 'slide-change',
            lessonId,
            slideId: targetSlide.id,
            sender: 'presenter',
          });
        }
        return next;
      });
    },
    [lessonId, slides],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const isInteractiveControl = Boolean(
        target?.closest('button, a, summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"]'),
      );

      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault();
        goStep(1);
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault();
        goStep(-1);
        return;
      }

      if (!shortcutsEnabled) {
        return;
      }

      if (event.key === 'j' || event.key === 'J') {
        event.preventDefault();
        goStep(1);
      } else if (event.key === 'k' || event.key === 'K') {
        event.preventDefault();
        goStep(-1);
      } else if (event.key === ' ' && !isInteractiveControl) {
        event.preventDefault();
        setTimerRunning((prev) => !prev);
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        addMarker('retake');
      } else if (event.key === 'x' || event.key === 'X') {
        event.preventDefault();
        addMarker('cut');
      } else if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        addMarker('highlight');
      } else if (event.key === 'c' || event.key === 'C') {
        if (activeSlide?.kind === 'step') {
          const textToCopy = activeSlide.command?.trim() || activeSlide.codeSnippet?.trim();
          if (textToCopy) {
            event.preventDefault();
            void copyText(textToCopy, 'คัดลอกคำสั่ง/โค้ดแล้ว');
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSlide, addMarker, copyText, goStep, shortcutsEnabled]);

  if (loading) {
    return (
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="fixed inset-0 z-50 flex items-center justify-center bg-background p-6 focus:outline-none"
      >
        <AdminLoadingState title="กำลังเปิดจอช่วยสอน" />
      </main>
    );
  }

  if (error || !lesson) {
    return (
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="fixed inset-0 z-50 flex items-center justify-center bg-background p-6 focus:outline-none"
      >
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
      </main>
    );
  }

  const targetSeconds = (guide.targetDurationMinutes ?? 0) * 60;
  const timerState =
    targetSeconds > 0 && elapsedSeconds > targetSeconds
      ? 'over'
      : targetSeconds > 0 && elapsedSeconds >= targetSeconds * 0.85
        ? 'near'
        : 'normal';

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background text-foreground md:overflow-hidden',
        darkTheme && 'dark',
      )}
    >
      <SkipToMainContent />
      {/* Top Studio Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 text-card-foreground sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/lessons/${lessonId}/edit`}>
              <ArrowLeft className="size-4" aria-hidden />
              ออก
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-foreground sm:text-lg">{lesson.title}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {navigation?.position ? (
                <span>
                  บทที่ {navigation.position} / {navigation.total}
                </span>
              ) : null}
              <span>สถานะ: {LESSON_PRODUCTION_STATUS_META[guide.productionStatus].label}</span>
              {slidePeerConnected ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                  <Link2 className="size-3" aria-hidden />
                  ซิงก์สไลด์ 2 จอแล้ว
                </span>
              ) : null}
              {guide.gitBranch ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void copyText(`git checkout ${guide.gitBranch}`, 'คัดลอกคำสั่ง git checkout แล้ว')}
                  className="h-6 font-mono text-xs"
                >
                  <GitBranch className="size-3" aria-hidden />
                  {guide.gitBranch}
                  <ClipboardCopy className="size-3" aria-hidden />
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Timer & Studio Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={cn(
              'flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-base font-semibold',
              timerState === 'over'
                ? 'border-destructive/60 bg-destructive/15 text-destructive'
                : timerState === 'near'
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'border-border bg-muted text-foreground',
            )}
          >
            <span>{formatMarkerTimestamp(elapsedSeconds)}</span>
            {guide.targetDurationMinutes ? (
              <span className="text-xs font-normal text-muted-foreground">
                / {guide.targetDurationMinutes}:00
              </span>
            ) : null}
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => setTimerRunning((prev) => !prev)}
              aria-label={timerRunning ? 'หยุดจับเวลา' : 'เริ่มจับเวลา'}
            >
              {timerRunning ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => {
                setTimerRunning(false);
                setElapsedSeconds(0);
              }}
              aria-label="รีเซ็ตเวลา"
            >
              <RotateCcw className="size-4" aria-hidden />
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="ลดขนาดตัวอักษร"
              onClick={() => setFontScale((prev) => Math.max(0.85, Number((prev - 0.15).toFixed(2))))}
            >
              A-
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="เพิ่มขนาดตัวอักษร"
              onClick={() => setFontScale((prev) => Math.min(1.6, Number((prev + 0.15).toFixed(2))))}
            >
              A+
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              onClick={() => setDarkTheme((prev) => !prev)}
              aria-label="สลับโหมดสีหน้าจอ"
            >
              {darkTheme ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={shortcutsEnabled ? 'outline' : 'secondary'}
              aria-pressed={shortcutsEnabled}
              onClick={() => setShortcutsEnabled((prev) => !prev)}
              aria-label={shortcutsEnabled ? 'ปิดคีย์ลัดแป้นพิมพ์ตัวอักษรเดียว' : 'เปิดคีย์ลัดแป้นพิมพ์ตัวอักษรเดียว'}
            >
              <Keyboard className="size-4" aria-hidden />
              {shortcutsEnabled ? 'คีย์ลัด: เปิด' : 'คีย์ลัด: ปิด'}
            </Button>
          </div>

          {navigation?.prevLesson || navigation?.nextLesson ? (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!navigation.prevLesson}
                onClick={() => navigation.prevLesson && navigateToLesson(navigation.prevLesson.id)}
                title={navigation.prevLesson?.title}
              >
                <ChevronLeft className="size-4" aria-hidden />
                บทก่อน
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!navigation.nextLesson}
                onClick={() => navigation.nextLesson && navigateToLesson(navigation.nextLesson.id)}
                title={navigation.nextLesson?.title}
              >
                บทถัดไป
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          ) : null}

          <Button
            type="button"
            size="sm"
            variant={showCodeOnSlide ? 'default' : 'outline'}
            onClick={() => {
              setShowCodeOnSlide((prev) => {
                const next = !prev;
                syncChannelRef.current?.post({
                  type: 'toggle-code',
                  lessonId,
                  visible: next,
                  sender: 'presenter',
                });
                return next;
              });
            }}
          >
            <Code2 className="size-4" aria-hidden />
            {showCodeOnSlide ? 'ซ่อน Prompt บนสไลด์' : 'โชว์ Prompt บนสไลด์'}
          </Button>

          <Button asChild size="sm" variant="outline">
            <Link href={`/admin/lessons/${lessonId}/slides`} target="_blank" rel="noopener noreferrer">
              <Monitor className="size-4" aria-hidden />
              เปิดสไลด์ฉายจอ
            </Link>
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() =>
              void persistGuide(
                { ...guide, productionStatus: 'recorded' },
                'อัปเดตสถานะเป็น "อัดแล้ว" และบันทึกจุดตัดต่อเรียบร้อย',
              )
            }
          >
            <CheckCircle2 className="size-4" aria-hidden />
            จบ: ตั้งเป็นอัดแล้ว
          </Button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 flex-col md:min-h-0 lg:flex-row">
        {/* Left Rail: Outline & Pre-record Checklist */}
        <aside
          aria-label="ลำดับการสอนและเช็กลิสต์"
          className="hidden w-80 shrink-0 flex-col justify-between overflow-y-auto border-r border-border bg-card p-4 text-card-foreground lg:flex"
        >
          <div className="grid gap-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              ลำดับการสอน (กด J / K เลื่อน)
            </div>
            {slides.length === 0 ? (
              <p className="text-sm text-muted-foreground">ยังไม่มีขั้นตอนในสคริปต์</p>
            ) : (
              slides.map((slide, index) => {
                const isActive = index === safeIndex;
                const isDone = Boolean(completedIds[slide.id]);
                return (
                  <Button
                    key={slide.id}
                    type="button"
                    variant="ghost"
                    onClick={() => selectSlide(index)}
                    className={cn(
                      'h-auto w-full justify-start gap-2 rounded-lg border px-3 py-2 text-left text-sm whitespace-normal',
                      isActive
                        ? 'border-primary bg-primary/10 font-semibold text-foreground'
                        : 'border-transparent text-foreground hover:bg-muted',
                    )}
                  >
                    <span className="mt-0.5 shrink-0 text-xs">
                      {isDone ? <Check className="size-4 text-emerald-500" aria-hidden /> : `${index + 1}.`}
                    </span>
                    <span className="line-clamp-2">{slide.title}</span>
                  </Button>
                );
              })
            )}
          </div>

          <div className="mt-6 border-t border-border pt-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              เช็กลิสต์ก่อนอัด
            </div>
            <div className="grid gap-1.5">
              {guide.preRecordChecklist.map((item, index) => {
                const checked = Boolean(checkedChecklist[index]);
                return (
                  <label
                    key={`${item}-${index}`}
                    className={cn(
                      'flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 text-xs text-foreground',
                      checked && 'line-through opacity-60',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) =>
                        setCheckedChecklist((prev) => ({ ...prev, [index]: event.target.checked }))
                      }
                      className="mt-0.5"
                    />
                    <span>{item}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Center Active Script Focus */}
        <main
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
          className="flex min-w-0 flex-1 flex-col justify-between bg-background p-5 text-foreground focus:outline-none sm:p-8 md:min-h-0 md:overflow-y-auto"
        >
          {!activeSlide ? (
            <div className="m-auto max-w-md text-center">
              <p className="text-lg font-semibold text-foreground">ยังไม่มีสคริปต์สำหรับบทเรียนนี้</p>
              <p className="mt-2 text-sm text-muted-foreground">
                กลับไปที่แท็บ &ldquo;สคริปต์ &amp; เตรียมสอน&rdquo; เพื่อเพิ่ม Hook และขั้นตอนการสอนก่อนเปิดจอช่วยอัด
              </p>
              <Button asChild className="mt-4">
                <Link href={`/admin/lessons/${lessonId}/edit`}>ไปเขียนสคริปต์บทนี้</Link>
              </Button>
            </div>
          ) : (
            <div className="mx-auto grid w-full max-w-4xl gap-6" style={{ fontSize: `${fontScale}rem` }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  ขั้นที่ {safeIndex + 1} / {slides.length}
                </span>
                <span className="text-xs text-muted-foreground">
                  คีย์ลัด: Space จับเวลา · J/K เลื่อนขั้น · C คัดลอกโค้ด · R/X/H จดจุดตัดต่อ
                </span>
              </div>

              <h2 className="text-[1.75em] font-bold leading-tight text-foreground">{activeSlide.title}</h2>

              {activeSlide.kind === 'hook' ? (
                <div className="rounded-2xl border border-border bg-card p-6 leading-relaxed whitespace-pre-wrap text-[1.15em] text-card-foreground">
                  {activeSlide.body}
                </div>
              ) : (
                <>
                  {activeSlide.screenCue?.trim() ? (
                    <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-[0.95em] text-foreground">
                      <Monitor className="mt-0.5 size-5 shrink-0 text-amber-500" aria-hidden />
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                          Screen Cue
                        </div>
                        <div className="mt-0.5">{activeSlide.screenCue}</div>
                      </div>
                    </div>
                  ) : null}

                  {activeSlide.slidePoints?.trim() ? (
                    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-foreground">
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        สิ่งที่ฉายบนสไลด์ (คนดูเห็น)
                      </div>
                      <ul className="grid gap-1.5 text-[0.95em]">
                        {activeSlide.slidePoints
                          .split('\n')
                          .map((line) => line.replace(/^[-•*]\s*/, '').trim())
                          .filter(Boolean)
                          .map((line, index) => (
                            <li key={index} className="flex items-start gap-2">
                              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                              <span>{line}</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ) : null}

                  {activeSlide.talkingPoints.trim() ? (
                    <div className="rounded-2xl border border-border bg-card p-6 text-card-foreground">
                      <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        สคริปต์พูด (เห็นเฉพาะผู้สอน — ไม่แสดงบนสไลด์)
                      </div>
                      <ul className="grid gap-3 leading-relaxed text-[1.1em]">
                        {activeSlide.talkingPoints
                          .split('\n')
                          .map((line) => line.replace(/^[-•*]\s*/, '').trim())
                          .filter(Boolean)
                          .map((line, index) => (
                            <li key={index} className="flex items-start gap-3">
                              <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" />
                              <span>{line}</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ) : null}

                  {activeSlide.command?.trim() ? (
                    <div className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
                      <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Terminal className="size-3.5" aria-hidden />
                          คำสั่ง Terminal
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void copyText(activeSlide.command!.trim(), 'คัดลอกคำสั่งแล้ว')}
                        >
                          <ClipboardCopy className="size-3.5" aria-hidden />
                          Copy (C)
                        </Button>
                      </div>
                      <pre tabIndex={0} className="overflow-x-auto p-4 font-mono text-[0.9em]">{activeSlide.command.trim()}</pre>
                    </div>
                  ) : null}

                  {activeSlide.codeSnippet?.trim() ? (
                    <div className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
                      <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-2 text-xs">
                        <span className="font-mono font-medium">
                          {activeSlide.codeLanguage?.trim() || 'code'}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void copyText(activeSlide.codeSnippet!.trim(), 'คัดลอกโค้ดแล้ว')}
                        >
                          <ClipboardCopy className="size-3.5" aria-hidden />
                          Copy (C)
                        </Button>
                      </div>
                      <pre tabIndex={0} className="overflow-x-auto p-4 font-mono text-[0.85em] leading-relaxed">
                        {activeSlide.codeSnippet.trim()}
                      </pre>
                    </div>
                  ) : null}
                </>
              )}

              <div className="flex items-center justify-between pt-4">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={safeIndex === 0}
                  onClick={() => goStep(-1)}
                >
                  <ArrowLeft className="size-4" aria-hidden />
                  ขั้นก่อนหน้า
                </Button>
                <Button
                  type="button"
                  size="lg"
                  disabled={safeIndex >= slides.length - 1}
                  onClick={() => goStep(1)}
                >
                  ขั้นถัดไป
                  <ArrowRight className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Bottom Recording Markers Bar */}
      <footer className="shrink-0 border-t border-border bg-card px-4 py-3 text-card-foreground sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">จดจุดตัดต่อ:</span>
            <Button type="button" size="sm" variant="outline" onClick={() => addMarker('retake')}>
              [R] พูดผิด / เอาใหม่
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => addMarker('cut')}>
              [X] ตัดออก
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => addMarker('highlight')}>
              [H] ไฮไลต์
            </Button>
            <div className="flex items-center gap-1.5">
              <Input
                value={markerNote}
                onChange={(event) => setMarkerNote(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && markerNote.trim()) {
                    event.preventDefault();
                    addMarker('note', markerNote);
                    setMarkerNote('');
                  }
                }}
                placeholder="จดโน้ตสั้นๆ + Enter"
                aria-label="โน้ตจุดตัดต่อ"
                className="h-8 w-44 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {guide.recordingMarkers.length > 0 ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void copyText(
                      formatMarkersExportText(lesson.title, guide.recordingMarkers),
                      'คัดลอกรายการจุดตัดต่อแล้ว',
                    )
                  }
                >
                  <ClipboardCopy className="size-3.5" aria-hidden />
                  Copy ({guide.recordingMarkers.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={saving}
                  onClick={() => void persistGuide(guide, 'บันทึกจุดตัดต่อลงฐานข้อมูลแล้ว')}
                >
                  <Save className="size-3.5" aria-hidden />
                  บันทึกจุดตัดต่อ
                </Button>
              </>
            ) : null}
          </div>
        </div>

        {guide.recordingMarkers.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {guide.recordingMarkers.slice(-6).map((marker) => (
              <span
                key={marker.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-foreground"
              >
                <span className="font-mono font-semibold">{formatMarkerTimestamp(marker.timeSeconds)}</span>
                <span>{RECORDING_MARKER_META[marker.kind].label}</span>
                {marker.note ? <span className="text-muted-foreground">({marker.note})</span> : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() =>
                    setGuide((prev) => ({
                      ...prev,
                      recordingMarkers: prev.recordingMarkers.filter((item) => item.id !== marker.id),
                    }))
                  }
                  aria-label="ลบจุดตัดต่อ"
                  className="size-7 text-muted-foreground hover:text-foreground"
                >
                  <Trash2 className="size-3" aria-hidden />
                </Button>
              </span>
            ))}
          </div>
        ) : null}
      </footer>
    </div>
  );
}
