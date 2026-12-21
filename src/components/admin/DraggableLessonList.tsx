'use client';

import {
  ArrowDown,
  ArrowUp,
  FileText,
  GripVertical,
  Info,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';

import {
  AdminEmptyState,
  AdminPendingLabel,
  AdminStatusBadge,
} from '@/components/admin/ui/AdminOperations';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardHeader,
} from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Progress } from '@/components/ui/progress';
import { showToast } from '@/components/ui/Toast';
import {
  moveLessonToSection,
  moveSection,
  type CourseStructure,
} from '@/lib/courses/course-structure';

import SortableLessonItem from './SortableLessonItem';
import {
  applyCourseStructure,
  filterLessons,
  getLessonHealth,
  moveLessonWithinBlock,
  readOutlineStructure,
  type CourseOutline,
  type Lesson,
  type LessonFilter,
  type LessonSection,
} from './draggable-lesson-helpers';

export {
  applyCourseStructure,
  filterLessons,
  formatLessonDuration,
  getLessonHealth,
  moveLessonWithinBlock,
  parseLessonDuration,
  readOutlineStructure,
  reorderLessonIds,
  type CourseOutline,
  type Lesson,
  type LessonFilter,
  type LessonSection,
} from './draggable-lesson-helpers';

interface DraggableLessonListProps {
  lessons: Lesson[];
  sections?: LessonSection[];
  courseId: string;
  onDelete: (lessonId: string) => void;
  onStructureChange: (outline: CourseOutline) => void;
  onRenameSection?: (section: LessonSection) => void;
  onDeleteSection?: (section: LessonSection) => void;
  onLessonUpdate?: (lessonId: string, data: Partial<Lesson>) => void;
}

export default function DraggableLessonList({
  lessons,
  sections = [],
  courseId,
  onDelete,
  onStructureChange,
  onRenameSection,
  onDeleteSection,
  onLessonUpdate,
}: DraggableLessonListProps) {
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LessonFilter>('all');
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [savingVideoId, setSavingVideoId] = useState<string | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const totalCount = lessons.length;
  const videoCount = lessons.filter((lesson) => lesson.videoUrl).length;
  const contentCount = lessons.filter((lesson) => lesson.content?.trim()).length;
  const readyCount = lessons.filter((lesson) => getLessonHealth(lesson).tone === 'success').length;
  const needsWorkCount = totalCount - readyCount;
  const progressPercent = totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 0;
  const isFiltering = search.trim() !== '' || filter !== 'all';
  const filteredLessons = useMemo(
    () => filterLessons(lessons, search, filter),
    [filter, lessons, search],
  );

  const handleSaveVideo = async (
    lessonId: string,
    videoUrl: string,
    videoDuration: number,
  ) => {
    setSavingVideoId(lessonId);
    try {
      const response = await fetch(`/api/admin/lessons/${lessonId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoUrl: videoUrl || null, videoDuration }),
      });
      if (!response.ok) {
        showToast('ไม่สามารถบันทึกวิดีโอได้ กรุณาลองใหม่', 'error');
        return;
      }
      onLessonUpdate?.(lessonId, { videoUrl: videoUrl || null, videoDuration });
      setEditingVideoId(null);
      showToast('บันทึกข้อมูลวิดีโอแล้ว', 'success');
    } catch {
      showToast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'error');
    } finally {
      setSavingVideoId(null);
    }
  };

  const outline = { lessons, sections };
  const structure = readOutlineStructure(outline);
  const blocks = [
    { section: null, lessonIds: structure.unsectionedLessonIds },
    ...structure.sections.map((block) => ({
      section: sections.find((section) => section.id === block.id) ?? null,
      lessonIds: block.lessonIds,
    })),
  ].filter((block, index) => index > 0 || block.lessonIds.length > 0 || sections.length === 0);
  const lessonsById = new Map(lessons.map((lesson) => [lesson.id, lesson]));
  const activeLesson = activeDragId ? lessonsById.get(activeDragId) ?? null : null;
  const activeLessonIndex = activeLesson ? lessons.findIndex((item) => item.id === activeLesson.id) : -1;

  // Optimistic: show the new order at once and restore the previous one if the save fails.
  const saveStructure = async (next: CourseStructure) => {
    const previous = outline;
    onStructureChange(applyCourseStructure(previous, next));
    setSaving(true);
    try {
      const response = await fetch(`/api/admin/courses/${courseId}/lessons/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (!response.ok) {
        onStructureChange(previous);
        const data = await response.json().catch(() => ({}));
        showToast(data.error || 'ไม่สามารถจัดลำดับได้ กรุณาลองใหม่', 'error');
      }
    } catch {
      onStructureChange(previous);
      showToast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragCancel = () => {
    setActiveDragId(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over || active.id === over.id || saving) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    // Lessons move between sections through the section picker, not by dragging.
    const reorderWithin = (ids: string[]) => {
      if (!ids.includes(activeId) || !ids.includes(overId)) return null;
      return arrayMove(ids, ids.indexOf(activeId), ids.indexOf(overId));
    };
    const unsectioned = reorderWithin(structure.unsectionedLessonIds);
    if (unsectioned) {
      void saveStructure({ ...structure, unsectionedLessonIds: unsectioned });
      return;
    }
    const sectionIndex = structure.sections.findIndex((block) => reorderWithin(block.lessonIds));
    if (sectionIndex < 0) return;
    void saveStructure({
      ...structure,
      sections: structure.sections.map((block, index) => (
        index === sectionIndex ? { ...block, lessonIds: reorderWithin(block.lessonIds)! } : block
      )),
    });
  };

  const handleMoveLesson = (lessonId: string, direction: -1 | 1) => {
    if (saving || isFiltering) return;
    const next = moveLessonWithinBlock(structure, lessonId, direction);
    if (next === structure) return;
    void saveStructure(next);
  };

  const handleMoveToSection = (lessonId: string, sectionId: string | null) => {
    if ((lessonsById.get(lessonId)?.sectionId ?? null) === sectionId) return;
    void saveStructure(moveLessonToSection(structure, lessonId, sectionId));
  };

  const tabs = [
    { value: 'all', label: 'ทั้งหมด', count: totalCount },
    { value: 'needs-work', label: 'ต้องตรวจ', count: needsWorkCount },
    { value: 'no-video', label: 'ไม่มีวิดีโอ', count: totalCount - videoCount },
    { value: 'ready', label: 'พร้อม', count: readyCount },
  ] as const;

  if (lessons.length === 0 && sections.length === 0) {
    return (
      <AdminEmptyState
        title="ยังไม่มีบทเรียน"
        description="เพิ่มบทเรียนแรกเพื่อเริ่มวางโครงสร้างคอร์ส แล้วค่อยเติมวิดีโอและเนื้อหา"
        icon={<FileText aria-hidden />}
      />
    );
  }

  const renderLesson = (
    lesson: Lesson,
    index: number,
    options: { disabledDrag?: boolean; canMoveUp: boolean; canMoveDown: boolean },
  ) => (
    <SortableLessonItem
      key={lesson.id}
      lesson={lesson}
      index={index}
      sections={sections}
      canMoveUp={options.canMoveUp}
      canMoveDown={options.canMoveDown}
      onMoveLesson={handleMoveLesson}
      onMoveToSection={handleMoveToSection}
      disabledMove={saving}
      onDelete={onDelete}
      editingVideoId={editingVideoId}
      onEditVideo={setEditingVideoId}
      onSaveVideo={handleSaveVideo}
      savingVideoId={savingVideoId}
      disabledDrag={options.disabledDrag}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 rounded-xl bg-muted/50 p-4 lg:grid-cols-[minmax(240px,1fr)_auto_auto] lg:items-end">
        <Field>
          <FieldLabel htmlFor="lesson-search">ค้นหาบทเรียน</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              id="lesson-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ชื่อบทเรียน"
            />
          </InputGroup>
        </Field>

        <div className="flex flex-wrap gap-2" role="group" aria-label="กรองบทเรียน">
          {tabs.map((tab) => (
            <Button
              key={tab.value}
              type="button"
              size="sm"
              variant={filter === tab.value ? 'default' : 'outline'}
              aria-pressed={filter === tab.value}
              onClick={() => setFilter(tab.value)}
            >
              {tab.label} <span className="tabular-nums">{tab.count}</span>
            </Button>
          ))}
        </div>

        {isFiltering ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch('');
              setFilter('all');
            }}
          >
            <X data-icon="inline-start" aria-hidden />
            ล้างตัวกรอง
          </Button>
        ) : <span />}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="text-muted-foreground">
            พร้อมใช้งาน {readyCount.toLocaleString('th-TH')}/{totalCount.toLocaleString('th-TH')}
          </span>
          <strong className="tabular-nums">{progressPercent}%</strong>
        </div>
        <Progress value={progressPercent} aria-label={`บทเรียนพร้อมใช้งาน ${progressPercent}%`} />
        <div className="flex flex-wrap gap-2">
          <AdminStatusBadge tone="info">
            วิดีโอ {videoCount.toLocaleString('th-TH')}/{totalCount.toLocaleString('th-TH')}
          </AdminStatusBadge>
          <AdminStatusBadge tone="success">
            เนื้อหา {contentCount.toLocaleString('th-TH')}/{totalCount.toLocaleString('th-TH')}
          </AdminStatusBadge>
          {saving ? (
            <AdminStatusBadge tone="info">
              <AdminPendingLabel>กำลังบันทึกลำดับ</AdminPendingLabel>
            </AdminStatusBadge>
          ) : null}
        </div>
      </div>

      {filteredLessons.length === 0 ? (
        <AdminEmptyState
          title="ไม่พบบทเรียน"
          description="ลองเปลี่ยนคำค้นหาหรือตัวกรองเพื่อดูบทเรียนอื่น"
          icon={<Search aria-hidden />}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch('');
                setFilter('all');
              }}
            >
              ล้างตัวกรอง
            </Button>
          }
        />
      ) : isFiltering ? (
        <div className="flex flex-col gap-3">
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground"
          >
            <span className="inline-flex items-center gap-2">
              <Info className="size-4 shrink-0" aria-hidden />
              หยุดการจัดลำดับชั่วคราวระหว่างค้นหาหรือกรองบทเรียน ล้างตัวกรองเพื่อย้ายลำดับ
            </span>
          </div>
          {filteredLessons.map((lesson) =>
            renderLesson(lesson, lessons.findIndex((item) => item.id === lesson.id), {
              disabledDrag: true,
              canMoveUp: false,
              canMoveDown: false,
            }),
          )}
        </div>
      ) : (
        <DndContext
          id={`lesson-sort-${courseId}`}
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{
            announcements: {
              onDragStart: () => 'เริ่มลากเพื่อจัดลำดับบทเรียน ใช้ปุ่มลูกศรเพื่อย้ายตำแหน่ง',
              onDragOver: () => 'ย้ายไปยังตำแหน่งใหม่แล้ว',
              onDragEnd: () => 'วางบทเรียนในตำแหน่งใหม่เรียบร้อยแล้ว',
              onDragCancel: () => 'ยกเลิกการจัดลำดับบทเรียนแล้ว',
            },
            screenReaderInstructions: {
              draggable: 'กด Space หรือ Enter เพื่อเริ่มจัดลำดับบทเรียน ใช้ลูกศรขึ้นลงเพื่อย้าย และกด Space หรือ Enter เพื่อวาง',
            },
          }}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="flex flex-col gap-6">
            {blocks.map((block, blockIndex) => {
              const sectionPosition = block.section
                ? structure.sections.findIndex((item) => item.id === block.section?.id)
                : -1;
              const blockLessons = block.lessonIds.flatMap((id) => lessonsById.get(id) ?? []);
              return (
                <div key={block.section?.id ?? 'unsectioned'} className="flex flex-col gap-3">
                  {block.section ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                      <h3 className="min-w-0 font-heading text-base font-semibold">
                        <span className="wrap-anywhere">{block.section.title}</span>{' '}
                        <span className="text-sm font-normal text-muted-foreground tabular-nums">
                          {blockLessons.length.toLocaleString('th-TH')} บท
                        </span>
                      </h3>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`ย้ายหมวด ${block.section.title} ขึ้น`}
                          disabled={saving || sectionPosition <= 0}
                          onClick={() => void saveStructure(moveSection(structure, block.section!.id, -1))}
                        >
                          <ArrowUp aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`ย้ายหมวด ${block.section.title} ลง`}
                          disabled={saving || sectionPosition >= structure.sections.length - 1}
                          onClick={() => void saveStructure(moveSection(structure, block.section!.id, 1))}
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                        {onRenameSection ? (
                          <Button type="button" variant="ghost" size="sm" onClick={() => onRenameSection(block.section!)}>
                            <Pencil data-icon="inline-start" aria-hidden />
                            แก้ชื่อ
                          </Button>
                        ) : null}
                        {onDeleteSection ? (
                          <Button type="button" variant="ghost" size="sm" onClick={() => onDeleteSection(block.section!)}>
                            <Trash2 data-icon="inline-start" aria-hidden />
                            ลบหมวด
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : sections.length > 0 ? (
                    <h3 className="border-b border-border pb-2 font-heading text-base font-semibold text-muted-foreground">
                      ยังไม่อยู่ในหมวด
                    </h3>
                  ) : null}
                  {blockLessons.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                      ยังไม่มีบทเรียนในหมวดนี้ เลือกหมวดจากเมนูของบทเรียนเพื่อย้ายเข้ามา
                    </p>
                  ) : (
                    <SortableContext
                      id={`lesson-block-${blockIndex}`}
                      items={block.lessonIds}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="flex flex-col gap-3">
                        {blockLessons.map((lesson, positionInBlock) => renderLesson(
                          lesson,
                          lessons.findIndex((item) => item.id === lesson.id),
                          {
                            disabledDrag: saving,
                            canMoveUp: positionInBlock > 0,
                            canMoveDown: positionInBlock < blockLessons.length - 1,
                          },
                        ))}
                      </div>
                    </SortableContext>
                  )}
                </div>
              );
            })}
          </div>
          <DragOverlay>
            {activeLesson ? (
              <Card size="sm" className="rounded-xl border-primary/40 bg-card shadow-lg">
                <CardHeader>
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center text-muted-foreground" aria-hidden>
                      <GripVertical className="size-4" />
                    </span>
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
                      {String(activeLessonIndex + 1).padStart(2, '0')}
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-foreground">{activeLesson.title}</span>
                      <AdminStatusBadge tone={getLessonHealth(activeLesson).tone}>
                        {getLessonHealth(activeLesson).label}
                      </AdminStatusBadge>
                    </div>
                  </div>
                </CardHeader>
              </Card>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}
