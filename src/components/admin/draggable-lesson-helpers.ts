import { arrayMove } from '@dnd-kit/sortable';

import {
  readCourseStructure,
  type CourseStructure,
} from '@/lib/courses/course-structure';
import { type LessonProductionStatus } from '@/lib/courses/teaching-guide';
import { parseDurationInput } from '@/lib/format';

export interface Lesson {
  id: string;
  title: string;
  content: string | null;
  videoUrl: string | null;
  videoDuration: number | null;
  orderIndex: number | null;
  isFreePreview: boolean | null;
  sectionId?: string | null;
  productionStatus?: LessonProductionStatus | null;
}

export interface LessonSection {
  id: string;
  title: string;
}

export type CourseOutline = { lessons: Lesson[]; sections: LessonSection[] };

export type LessonFilter = 'all' | 'needs-work' | 'no-video' | 'ready';

export function formatLessonDuration(totalSeconds: number | null) {
  const safeSeconds = totalSeconds || 0;
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

export function parseLessonDuration(value: string) {
  return parseDurationInput(value);
}

export function getLessonHealth(lesson: Lesson) {
  const hasContent = Boolean(lesson.content?.trim());
  const hasVideo = Boolean(lesson.videoUrl);

  if (hasVideo && hasContent) {
    return { label: 'พร้อมใช้งาน', tone: 'success' as const };
  }
  if (!hasVideo && !hasContent) {
    return { label: 'ขาดวิดีโอและเนื้อหา', tone: 'danger' as const };
  }
  return {
    label: hasVideo ? 'ขาดเนื้อหา' : 'ขาดวิดีโอ',
    tone: 'warning' as const,
  };
}

export function filterLessons(lessons: Lesson[], search: string, filter: LessonFilter) {
  const normalizedSearch = search.trim().toLocaleLowerCase('th');
  return lessons.filter((lesson) => {
    const health = getLessonHealth(lesson);
    if (normalizedSearch && !lesson.title.toLocaleLowerCase('th').includes(normalizedSearch)) {
      return false;
    }
    if (filter === 'needs-work' && health.tone === 'success') return false;
    if (filter === 'no-video' && lesson.videoUrl) return false;
    if (filter === 'ready' && health.tone !== 'success') return false;
    return true;
  });
}

export function reorderLessonIds(lessons: Lesson[], activeId: string, overId: string) {
  const oldIndex = lessons.findIndex((lesson) => lesson.id === activeId);
  const newIndex = lessons.findIndex((lesson) => lesson.id === overId);
  if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) {
    return lessons.map((lesson) => lesson.id);
  }
  return arrayMove(lessons, oldIndex, newIndex).map((lesson) => lesson.id);
}

/** Moves a lesson one slot up or down within its current section or unsectioned block. */
export function moveLessonWithinBlock(
  structure: CourseStructure,
  lessonId: string,
  direction: -1 | 1,
): CourseStructure {
  const shiftInList = (ids: string[]) => {
    const index = ids.indexOf(lessonId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return null;
    return arrayMove(ids, index, target);
  };

  const shiftedUnsectioned = shiftInList(structure.unsectionedLessonIds);
  if (shiftedUnsectioned) {
    return { ...structure, unsectionedLessonIds: shiftedUnsectioned };
  }

  let changed = false;
  const sections = structure.sections.map((block) => {
    const shifted = shiftInList(block.lessonIds);
    if (!shifted) return block;
    changed = true;
    return { ...block, lessonIds: shifted };
  });

  return changed ? { ...structure, sections } : structure;
}

export function readOutlineStructure({ lessons, sections }: CourseOutline): CourseStructure {
  return readCourseStructure({
    sections,
    lessons: lessons.map((lesson) => ({ id: lesson.id, sectionId: lesson.sectionId ?? null })),
  });
}

/** Reorders the outline to match a structure, the same way the server will. */
export function applyCourseStructure(outline: CourseOutline, structure: CourseStructure): CourseOutline {
  const lessonsById = new Map(outline.lessons.map((lesson) => [lesson.id, lesson]));
  const sectionsById = new Map(outline.sections.map((section) => [section.id, section]));
  const blocks = [
    { sectionId: null, lessonIds: structure.unsectionedLessonIds },
    ...structure.sections.map((section) => ({ sectionId: section.id, lessonIds: section.lessonIds })),
  ];
  return {
    sections: structure.sections.flatMap((section) => sectionsById.get(section.id) ?? []),
    lessons: blocks.flatMap((block) => block.lessonIds.flatMap((id) => {
      const lesson = lessonsById.get(id);
      return lesson ? [{ ...lesson, sectionId: block.sectionId }] : [];
    })),
  };
}
