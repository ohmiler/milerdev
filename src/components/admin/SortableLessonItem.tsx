'use client';

import {
  ArrowDown,
  ArrowUp,
  FileText,
  Film,
  GripVertical,
  Monitor,
  MoreHorizontal,
  Pencil,
  Presentation,
  Save,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import {
  AdminPendingLabel,
  AdminStatusBadge,
} from '@/components/admin/ui/AdminOperations';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { LESSON_PRODUCTION_STATUS_META } from '@/lib/courses/teaching-guide';
import { cn } from '@/lib/utils';

import {
  formatLessonDuration,
  getLessonHealth,
  parseLessonDuration,
  type Lesson,
  type LessonSection,
} from './draggable-lesson-helpers';

export interface SortableLessonItemProps {
  lesson: Lesson;
  index: number;
  sections: LessonSection[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveLesson: (lessonId: string, direction: -1 | 1) => void;
  onMoveToSection: (lessonId: string, sectionId: string | null) => void;
  onDelete: (lessonId: string) => void;
  editingVideoId: string | null;
  onEditVideo: (lessonId: string | null) => void;
  onSaveVideo: (lessonId: string, videoUrl: string, videoDuration: number) => void;
  savingVideoId: string | null;
  disabledDrag?: boolean;
  disabledMove?: boolean;
}

export default function SortableLessonItem({
  lesson,
  index,
  sections,
  canMoveUp,
  canMoveDown,
  onMoveLesson,
  onMoveToSection,
  onDelete,
  editingVideoId,
  onEditVideo,
  onSaveVideo,
  savingVideoId,
  disabledDrag,
  disabledMove,
}: SortableLessonItemProps) {
  const [videoUrl, setVideoUrl] = useState(lesson.videoUrl || '');
  const [videoDuration, setVideoDuration] = useState(formatLessonDuration(lesson.videoDuration));
  const isEditing = editingVideoId === lesson.id;
  const isSaving = savingVideoId === lesson.id;
  const health = getLessonHealth(lesson);
  const hasContent = Boolean(lesson.content?.trim());
  const hasVideo = Boolean(lesson.videoUrl);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: lesson.id, disabled: disabledDrag });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const toggleVideoEditor = () => {
    if (isEditing) {
      onEditVideo(null);
      return;
    }
    setVideoUrl(lesson.videoUrl || '');
    setVideoDuration(formatLessonDuration(lesson.videoDuration));
    onEditVideo(lesson.id);
  };

  return (
    <Card
      ref={setNodeRef}
      style={style}
      size="sm"
      className={cn(
        'overflow-visible rounded-xl shadow-none transition-opacity',
        isEditing && 'ring-primary/30',
        isDragging && 'border-dashed border-primary/50',
      )}
    >
      {/* On narrow screens the actions wrap below the title instead of squeezing it. */}
      <CardHeader className="max-sm:grid-cols-1!">
        <div className="flex min-w-0 items-start gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-9 touch-none cursor-grab active:cursor-grabbing disabled:cursor-not-allowed"
            aria-label={`ย้ายลำดับบทเรียน ${lesson.title}`}
            disabled={disabledDrag}
            {...attributes}
            {...listeners}
          >
            <GripVertical aria-hidden />
          </Button>
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
            {String(index + 1).padStart(2, '0')}
          </span>
          <div className="min-w-0">
            <CardTitle className="flex flex-wrap items-center gap-2">
              <Link
                href={`/admin/lessons/${lesson.id}/edit`}
                className="truncate hover:text-link hover:underline"
              >
                {lesson.title}
              </Link>
              <AdminStatusBadge tone={health.tone}>{health.label}</AdminStatusBadge>
              {lesson.productionStatus ? (
                <AdminStatusBadge tone={LESSON_PRODUCTION_STATUS_META[lesson.productionStatus].tone}>
                  {LESSON_PRODUCTION_STATUS_META[lesson.productionStatus].label}
                </AdminStatusBadge>
              ) : null}
            </CardTitle>
            <CardDescription className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
              <span className="tabular-nums">{formatLessonDuration(lesson.videoDuration)}</span>
              <span className={cn('inline-flex items-center gap-1', hasVideo ? 'text-foreground' : 'text-muted-foreground')}>
                <Film className="size-3.5" aria-hidden />
                {hasVideo ? 'มีวิดีโอ' : 'ไม่มีวิดีโอ'}
              </span>
              <span className={cn('inline-flex items-center gap-1', hasContent ? 'text-foreground' : 'text-muted-foreground')}>
                <FileText className="size-3.5" aria-hidden />
                {hasContent ? 'มีเนื้อหา' : 'ไม่มีเนื้อหา'}
              </span>
              {lesson.isFreePreview ? (
                <span className="inline-flex items-center font-medium text-warning">
                  บทเรียนทดลอง
                </span>
              ) : null}
            </CardDescription>
            {sections.length > 0 ? (
              <NativeSelect
                size="sm"
                className="mt-3 max-w-full"
                aria-label={`หมวดของบทเรียน ${lesson.title}`}
                value={lesson.sectionId ?? ''}
                disabled={disabledMove}
                onChange={(event) => onMoveToSection(lesson.id, event.target.value || null)}
              >
                <NativeSelectOption value="">ไม่อยู่ในหมวด</NativeSelectOption>
                {sections.map((section) => (
                  <NativeSelectOption key={section.id} value={section.id}>{section.title}</NativeSelectOption>
                ))}
              </NativeSelect>
            ) : null}
          </div>
        </div>
        <CardAction className="flex flex-wrap items-center justify-end gap-1.5 max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-auto max-sm:justify-self-start max-sm:justify-start">
          <div className="inline-flex items-center gap-0.5" role="group" aria-label={`จัดลำดับบทเรียน ${lesson.title}`}>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-9"
              aria-label={`เลื่อนบทเรียน ${lesson.title} ขึ้น`}
              disabled={disabledDrag || disabledMove || !canMoveUp}
              onClick={() => onMoveLesson(lesson.id, -1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-9"
              aria-label={`เลื่อนบทเรียน ${lesson.title} ลง`}
              disabled={disabledDrag || disabledMove || !canMoveDown}
              onClick={() => onMoveLesson(lesson.id, 1)}
            >
              <ArrowDown aria-hidden />
            </Button>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleVideoEditor}
          >
            <Video data-icon="inline-start" aria-hidden />
            {lesson.videoUrl ? 'แก้วิดีโอ' : 'เพิ่มวิดีโอ'}
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/lessons/${lesson.id}/slides`} target="_blank" rel="noopener noreferrer">
              <Monitor data-icon="inline-start" aria-hidden />
              สไลด์
              <span className="sr-only"> (เปิดในแท็บใหม่)</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/lessons/${lesson.id}/present`} target="_blank" rel="noopener noreferrer">
              <Presentation data-icon="inline-start" aria-hidden />
              จอสอน
              <span className="sr-only"> (เปิดในแท็บใหม่)</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/lessons/${lesson.id}/edit`}>
              <Pencil data-icon="inline-start" aria-hidden />
              แก้ไข
            </Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-9"
                aria-label={`ตัวเลือกเพิ่มเติมของบทเรียน ${lesson.title}`}
              >
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => onDelete(lesson.id)}
              >
                <Trash2 aria-hidden />
                ลบบทเรียน
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardAction>
      </CardHeader>

      {isEditing ? (
        <CardContent className="border-t border-border pt-(--card-spacing)">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
              <Field>
                <FieldLabel htmlFor={`lesson-video-${lesson.id}`}>แหล่งวิดีโอ</FieldLabel>
                <Input
                  id={`lesson-video-${lesson.id}`}
                  type="text"
                  value={videoUrl}
                  onChange={(event) => setVideoUrl(event.target.value)}
                  placeholder="Bunny Video GUID หรือ Embed URL"
                  autoFocus
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`lesson-duration-${lesson.id}`}>ความยาว (นาที)</FieldLabel>
                <Input
                  id={`lesson-duration-${lesson.id}`}
                  type="text"
                  value={videoDuration}
                  onChange={(event) => {
                    if (/^[0-9:.]*$/.test(event.target.value)) {
                      setVideoDuration(event.target.value);
                    }
                  }}
                  placeholder="10:30 หรือ 1:05:30"
                />
              </Field>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => onSaveVideo(
                  lesson.id,
                  videoUrl,
                  parseLessonDuration(videoDuration),
                )}
                disabled={isSaving}
              >
                {isSaving ? (
                  <AdminPendingLabel>กำลังบันทึก</AdminPendingLabel>
                ) : (
                  <>
                    <Save data-icon="inline-start" aria-hidden />
                    บันทึกวิดีโอ
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEditVideo(null)}
                disabled={isSaving}
              >
                <X data-icon="inline-start" aria-hidden />
                ยกเลิก
              </Button>
            </div>
          </FieldGroup>
        </CardContent>
      ) : null}
    </Card>
  );
}
