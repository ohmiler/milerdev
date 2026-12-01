'use client';

import { useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import BunnyPlayer from '@/components/video/BunnyPlayer';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

interface CoursePreviewVideoProps {
  previewVideoUrl: string;
}

export default function CoursePreviewVideo({ previewVideoUrl }: CoursePreviewVideoProps) {
  const [showModal, setShowModal] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog open={showModal} onOpenChange={setShowModal}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="coursePreview"
          className="group absolute inset-0 z-10 h-auto w-full rounded-none whitespace-normal"
          aria-label="ดูวิดีโอตัวอย่างคอร์ส"
        >
          {/* ADR 0022: a label in the corner, so the cover stays readable. */}
          <span className="absolute bottom-3.5 left-3.5 inline-flex items-center gap-2 rounded-full bg-navy/90 py-1.5 pr-4 pl-1.5 text-sm font-semibold text-background shadow-lg transition-transform group-hover:-translate-y-0.5 motion-reduce:transition-none" aria-hidden="true">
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
        className="w-[calc(100%-2rem)] gap-0 rounded-2xl p-0 sm:max-w-[min(64rem,calc((100dvh-10rem)*16/9))]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          closeButtonRef.current?.focus();
        }}
      >
        <div className="flex items-start justify-between gap-4 p-4 sm:p-5">
          <DialogHeader className="min-w-0 gap-2">
            <DialogTitle>วิดีโอตัวอย่างคอร์ส</DialogTitle>
            <DialogDescription>ดูเนื้อหาและรูปแบบการสอนก่อนตัดสินใจสมัครเรียน</DialogDescription>
          </DialogHeader>
          <DialogClose asChild>
            <Button ref={closeButtonRef} type="button" variant="ghost" size="icon" className="shrink-0" aria-label="ปิดตัวอย่าง">
              <X aria-hidden="true" />
            </Button>
          </DialogClose>
        </div>
        {showModal && <BunnyPlayer videoId={previewVideoUrl} autoplay className="rounded-none" />}
      </DialogContent>
    </Dialog>
  );
}
