import Image from 'next/image';
import Link from 'next/link';
import { PlayCircle } from 'lucide-react';

import SectionHeader from '@/components/layout/SectionHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { HomeFreeLessonPreview } from '@/lib/home/free-lesson';

function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The real product before the price (ADR 0021): the starting course's free lessons, each a link a visitor
 * can open without an account, beside a picture of the learning page.
 */
export default function HomeLessonPreview({ preview }: { preview: HomeFreeLessonPreview }) {
  const [first] = preview.lessons;

  return (
    <section
      data-home-section="lesson-preview"
      aria-labelledby="home-lesson-title"
      className="border-b bg-background py-16 sm:py-20 lg:py-24"
    >
      <div className="container grid items-center gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
        <div className="min-w-0">
          <SectionHeader
            id="home-lesson-title"
            eyebrow="ดูก่อนจ่าย"
            title="เปิดบทเรียนจริงได้เลย ไม่ต้องสมัครสมาชิก"
            description={`บทเรียนทดลองของ ${preview.courseTitle} เปิดให้ดูฟรี เห็นวิธีสอน เสียง และโค้ดจริงก่อนตัดสินใจ`}
          />
          <ul className="mt-7 flex flex-col border-t">
            {preview.lessons.map((lesson) => (
              <li key={lesson.id} className="border-b">
                <Link
                  href={lesson.href}
                  className="group -mx-3 flex min-h-14 items-center gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 motion-reduce:transition-none"
                >
                  <PlayCircle className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-link motion-reduce:transition-none" aria-hidden="true" />
                  <span className="min-w-0 flex-1 font-medium transition-colors group-hover:text-link motion-reduce:transition-none">{lesson.title}</span>
                  {lesson.durationSeconds ? (
                    <span className="text-sm text-muted-foreground tabular-nums">{formatClock(lesson.durationSeconds)}</span>
                  ) : null}
                  <Badge variant="secondary">ดูฟรี</Badge>
                </Link>
              </li>
            ))}
          </ul>
          <Button asChild size="lg" variant="outline" className="mt-7">
            <Link href={first.href}>
              <PlayCircle data-icon="inline-start" aria-hidden="true" />
              เริ่มดูบทแรก
            </Link>
          </Button>
        </div>
        <div className="min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-muted shadow-[var(--academy-shadow-card)]">
          <div className="flex gap-1.5 border-b bg-muted px-4 py-3" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-border" />
            <span className="size-2.5 rounded-full bg-border" />
            <span className="size-2.5 rounded-full bg-border" />
          </div>
          <Image
            src="/images/home/lesson-preview.webp"
            alt="ตัวอย่างหน้าเรียนของ MilerDev: วิดีโอบทเรียน และรายการบทที่เปิดดูฟรีกับบทที่ล็อกไว้"
            width={1600}
            height={1000}
            sizes="(min-width: 1024px) 640px, 100vw"
            className="block h-auto w-full bg-muted"
          />
        </div>
      </div>
    </section>
  );
}
