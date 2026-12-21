'use client';

import {
  ArrowLeft,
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
  Sun,
} from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import {
  LESSON_PRODUCTION_STATUS_META,
  formatMarkerTimestamp,
  type TeachingGuidePayload,
} from '@/lib/courses/teaching-guide';
import { cn } from '@/lib/utils';

export interface PresenterNavigationMeta {
  position: number | null;
  total: number;
  prevLesson: { id: string; title: string } | null;
  nextLesson: { id: string; title: string } | null;
}

interface LessonPresenterHeaderProps {
  lessonId: string;
  lessonTitle: string;
  guide: TeachingGuidePayload;
  navigation: PresenterNavigationMeta | null;
  slidePeerConnected: boolean;
  elapsedSeconds: number;
  timerRunning: boolean;
  timerState: 'normal' | 'near' | 'over';
  darkTheme: boolean;
  shortcutsEnabled: boolean;
  showCodeOnSlide: boolean;
  saving: boolean;
  onCopyGitBranch: (branch: string) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onDecreaseFont: () => void;
  onIncreaseFont: () => void;
  onToggleTheme: () => void;
  onToggleShortcuts: () => void;
  onNavigateLesson: (targetLessonId: string) => void;
  onToggleCodeOnSlide: () => void;
  onMarkRecorded: () => void;
}

export default function LessonPresenterHeader({
  lessonId,
  lessonTitle,
  guide,
  navigation,
  slidePeerConnected,
  elapsedSeconds,
  timerRunning,
  timerState,
  darkTheme,
  shortcutsEnabled,
  showCodeOnSlide,
  saving,
  onCopyGitBranch,
  onToggleTimer,
  onResetTimer,
  onDecreaseFont,
  onIncreaseFont,
  onToggleTheme,
  onToggleShortcuts,
  onNavigateLesson,
  onToggleCodeOnSlide,
  onMarkRecorded,
}: LessonPresenterHeaderProps) {
  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 text-card-foreground sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button asChild variant="outline" size="sm">
          <Link href={`/admin/lessons/${lessonId}/edit`}>
            <ArrowLeft className="size-4" aria-hidden />
            ออก
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold text-foreground sm:text-lg">{lessonTitle}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {navigation?.position ? (
              <span>
                บทที่ {navigation.position} / {navigation.total}
              </span>
            ) : null}
            <span>สถานะ: {LESSON_PRODUCTION_STATUS_META[guide.productionStatus].label}</span>
            {slidePeerConnected ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-muted px-2 py-0.5 font-medium text-success">
                <Link2 className="size-3" aria-hidden />
                ซิงก์สไลด์ 2 จอแล้ว
              </span>
            ) : null}
            {guide.gitBranch ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onCopyGitBranch(guide.gitBranch!)}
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
                ? 'border-warning/50 bg-warning-muted text-warning'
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
            onClick={onToggleTimer}
            aria-label={timerRunning ? 'หยุดจับเวลา' : 'เริ่มจับเวลา'}
          >
            {timerRunning ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            onClick={onResetTimer}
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
            onClick={onDecreaseFont}
          >
            A-
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="เพิ่มขนาดตัวอักษร"
            onClick={onIncreaseFont}
          >
            A+
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            onClick={onToggleTheme}
            aria-label="สลับโหมดสีหน้าจอ"
          >
            {darkTheme ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={shortcutsEnabled ? 'outline' : 'secondary'}
            aria-pressed={shortcutsEnabled}
            onClick={onToggleShortcuts}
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
              onClick={() => navigation.prevLesson && onNavigateLesson(navigation.prevLesson.id)}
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
              onClick={() => navigation.nextLesson && onNavigateLesson(navigation.nextLesson.id)}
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
          onClick={onToggleCodeOnSlide}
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
          variant="secondary"
          disabled={saving}
          onClick={onMarkRecorded}
        >
          <CheckCircle2 className="size-4" aria-hidden />
          จบ: ตั้งเป็นอัดแล้ว
        </Button>
      </div>
    </header>
  );
}
