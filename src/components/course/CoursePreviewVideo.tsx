'use client';

import { useCallback, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import BunnyPlayer from '@/components/video/BunnyPlayer';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { isBunnyEmbedUrl, isSignedBunnyUrlExpiring } from '@/lib/video/preview-url';

interface CoursePreviewVideoProps {
  previewVideoUrl: string;
  courseSlug?: string;
}

export default function CoursePreviewVideo({ previewVideoUrl, courseSlug }: CoursePreviewVideoProps) {
  const [showModal, setShowModal] = useState(false);
  const [refreshedEntry, setRefreshedEntry] = useState<{
    sourceUrl: string;
    refreshedUrl: string;
  } | null>(null);
  const [isRefreshingUrl, setIsRefreshingUrl] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const refreshRequestIdRef = useRef(0);

  const trimmedInitialUrl = previewVideoUrl.trim();
  const activeVideoUrl = refreshedEntry?.sourceUrl === trimmedInitialUrl
    ? refreshedEntry.refreshedUrl
    : trimmedInitialUrl;
  const canRefreshSignedUrl = Boolean(courseSlug && isBunnyEmbedUrl(activeVideoUrl));

  const refreshPreviewVideoUrl = useCallback(async () => {
    if (!courseSlug) return;
    const requestId = refreshRequestIdRef.current + 1;
    refreshRequestIdRef.current = requestId;
    setIsRefreshingUrl(true);

    try {
      const response = await fetch(`/api/courses/${encodeURIComponent(courseSlug)}/preview-video`, {
        cache: 'no-store',
      });
      if (!response.ok) return;
      const data = (await response.json()) as { previewVideoUrl?: unknown };
      if (
        refreshRequestIdRef.current === requestId
        && typeof data.previewVideoUrl === 'string'
        && data.previewVideoUrl.trim()
      ) {
        setRefreshedEntry({
          sourceUrl: trimmedInitialUrl,
          refreshedUrl: data.previewVideoUrl.trim(),
        });
      }
    } catch {
      // Keep the existing preview URL if refresh fails transiently.
    } finally {
      if (refreshRequestIdRef.current === requestId) {
        setIsRefreshingUrl(false);
      }
    }
  }, [courseSlug, trimmedInitialUrl]);

  if (!trimmedInitialUrl) {
    return null;
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setShowModal(nextOpen);
    if (!nextOpen) {
      refreshRequestIdRef.current += 1;
      setIsRefreshingUrl(false);
      return;
    }
    if (courseSlug && isSignedBunnyUrlExpiring(activeVideoUrl)) {
      void refreshPreviewVideoUrl();
    }
  };

  return (
    <Dialog open={showModal} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="coursePreview"
          className="group absolute inset-0 z-10 h-auto w-full rounded-[inherit] whitespace-normal focus-visible:ring-inset focus-visible:ring-offset-0"
          aria-label="ดูวิดีโอตัวอย่างคอร์ส"
        >
          {/* ADR 0022: a label in the corner, so the cover stays readable. */}
          <span
            className="absolute bottom-3.5 left-3.5 inline-flex items-center gap-2 rounded-full bg-navy/90 py-1.5 pr-4 pl-1.5 text-sm font-semibold text-navy-foreground shadow-lg transition-transform group-hover:-translate-y-0.5 group-focus-visible:ring-2 group-focus-visible:ring-link-inverse group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-navy motion-reduce:transition-none"
            aria-hidden="true"
          >
            <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
              <Play className="size-3.5" fill="currentColor" />
            </span>
            ดูตัวอย่างคอร์ส
          </span>
        </Button>
      </DialogTrigger>

      <DialogContent
        size="media"
        showCloseButton={false}
        className="w-[calc(100%-2rem)] gap-0 rounded-2xl p-0 sm:max-w-[min(64rem,max(20rem,calc((100dvh-10rem)*16/9)))]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          closeButtonRef.current?.focus();
        }}
      >
        <div className="flex items-start justify-between gap-4 p-4 sm:p-5">
          <DialogHeader className="min-w-0 gap-2 pr-0">
            <DialogTitle>วิดีโอตัวอย่างคอร์ส</DialogTitle>
            <DialogDescription className="text-pretty">ดูเนื้อหาและรูปแบบการสอนก่อนตัดสินใจลงทะเบียนเรียน</DialogDescription>
          </DialogHeader>
          <DialogClose asChild>
            <Button ref={closeButtonRef} type="button" variant="ghost" size="icon" className="shrink-0" aria-label="ปิดตัวอย่าง">
              <X aria-hidden="true" />
            </Button>
          </DialogClose>
        </div>
        <div className="aspect-video overflow-hidden bg-navy">
          {showModal && isRefreshingUrl ? (
            <div
              role="status"
              aria-label="กำลังเตรียมวิดีโอตัวอย่างคอร์ส"
              data-preview-refreshing
              className="size-full bg-gradient-to-br from-navy via-navy-raised to-navy animate-pulse motion-reduce:animate-none"
            />
          ) : showModal ? (
            <BunnyPlayer
              videoId={activeVideoUrl}
              autoplay
              mode="preview"
              onRetry={canRefreshSignedUrl ? refreshPreviewVideoUrl : undefined}
              className="rounded-none"
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
