'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ListVideo, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import SkipToMainContent from '@/components/layout/SkipToMainContent';
import { Button } from '@/components/ui/button';

export interface LearningNavbarProps {
  courseSlug: string;
  courseTitle: string;
  lessonTitle: string;
  currentIndex: number;
  totalCount: number;
  progressPercent: number;
  isEnrolled: boolean;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenSidebar: (returnFocus: HTMLElement | null) => void;
}

export default function LearningNavbar({
  courseSlug,
  courseTitle,
  lessonTitle,
  currentIndex,
  totalCount,
  progressPercent,
  isEnrolled,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenSidebar,
}: LearningNavbarProps) {
  return (
    <>
      <SkipToMainContent />
      <header className="sticky top-0 z-40 h-16 border-b border-border/80 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85" data-surface="learning" aria-label="แถบควบคุมการเรียน">
        <div className="flex h-full items-center gap-3 px-3 sm:px-5">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="hidden lg:inline-flex"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? 'แสดงรายการบทเรียน' : 'ซ่อนรายการบทเรียน'}
            title={sidebarCollapsed ? 'แสดงรายการบทเรียน (Ctrl+B)' : 'ซ่อนรายการบทเรียน (Ctrl+B)'}
            aria-pressed={sidebarCollapsed}
            data-learning-control="curriculum"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen data-icon="inline-start" aria-hidden="true" />
            ) : (
              <PanelLeftClose data-icon="inline-start" aria-hidden="true" />
            )}
          </Button>
          {/* A visible word beside the icon: the lesson list is the main way around on phones. */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 shrink-0 lg:hidden"
            onClick={(event) => onOpenSidebar(event.currentTarget)}
            title="เปิดรายการบทเรียน"
            data-learning-control="curriculum"
          >
            {/* The name comes from this content, so the visible word stays inside it (WCAG 2.5.3). */}
            <ListVideo data-icon="inline-start" aria-hidden="true" />
            <span className="sr-only">เปิดรายการ</span>บทเรียน
          </Button>

          <Link
            href="/"
            className="hidden items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:flex"
            aria-label="MilerDev หน้าแรก"
          >
            <Image
              src="/milerdev-logo-transparent.png"
              alt=""
              width={32}
              height={32}
              className="size-8 object-contain"
            />
            <span className="font-heading text-sm font-semibold" translate="no">MilerDev</span>
          </Link>

          <div className="mx-2 hidden h-6 w-px bg-border sm:block" aria-hidden="true" />

          <div className="min-w-0 flex-1">
            <p className="hidden truncate text-caption text-muted-foreground sm:block">{courseTitle}</p>
            <strong className="block truncate text-sm font-semibold">{lessonTitle}</strong>
          </div>

          <div role="status" className="flex shrink-0 items-center gap-2 rounded-full border border-border/70 bg-muted px-3 py-1 text-caption font-medium text-foreground/80 tabular-nums" aria-label={isEnrolled ? `ความคืบหน้า ${progressPercent}%` : 'บทเรียนทดลอง'}>
            <span>{isEnrolled ? `${progressPercent}%` : 'ทดลองเรียน'}</span>
            <span className="hidden text-muted-foreground sm:inline" aria-hidden="true">·</span>
            <span className="hidden text-muted-foreground tabular-nums sm:inline">{currentIndex + 1} / {totalCount}</span>
          </div>

          <Button asChild size="icon-sm" variant="ghost" className="min-h-11 min-w-11 lg:w-auto lg:px-3">
            <Link
              href={`/courses/${courseSlug}`}
              title="กลับไปหน้าคอร์ส"
              data-learning-control="course-exit"
            >
              {/* Icon-only below lg; the name comes from the content at every width (WCAG 2.5.3). */}
              <ArrowLeft data-icon="inline-start" aria-hidden="true" />
              <span className="sr-only lg:not-sr-only">กลับหน้าคอร์ส</span>
              {' '}<span className="sr-only">{courseTitle}</span>
            </Link>
          </Button>
        </div>
        {isEnrolled ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-border/40" aria-hidden="true">
            <div
              className="h-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${Math.max(0, Math.min(100, progressPercent))}%` }}
            />
          </div>
        ) : null}
      </header>
    </>
  );
}
