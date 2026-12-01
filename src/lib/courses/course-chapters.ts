// The course page's curriculum chapters and projects, read from the sections an admin set up (ADR 0022).
import { groupBySection, type CurriculumGroup } from '@/lib/courses/course-structure';

type ChapterLesson = {
  videoDuration: number | null;
  isFreePreview: boolean | null;
  sectionId?: string | null;
  sectionTitle?: string | null;
};

export type CourseChapter<T> = CurriculumGroup<T> & {
  durationSeconds: number;
  /** A section titled "Workshop …" is a project the learner builds. */
  isWorkshop: boolean;
};

const WORKSHOP_TITLE = /\bworkshop\b/i;

/** Consecutive lessons of one section, in learning order, with the section's total length. */
export function readCourseChapters<T extends ChapterLesson>(lessons: readonly T[]): CourseChapter<T>[] {
  return groupBySection(lessons.map((lesson, index) => ({ lesson, index }))).map((group) => ({
    ...group,
    durationSeconds: group.items.reduce((sum, { lesson }) => sum + (lesson.videoDuration ?? 0), 0),
    isWorkshop: Boolean(group.title && WORKSHOP_TITLE.test(group.title)),
  }));
}

/** True when every free preview comes before any locked lesson, so the page may say "the first N lessons". */
export function freePreviewsLeadTheCourse(lessons: readonly Pick<ChapterLesson, 'isFreePreview'>[]): boolean {
  const freeCount = lessons.filter((lesson) => lesson.isFreePreview).length;
  return freeCount > 0 && lessons.slice(0, freeCount).every((lesson) => lesson.isFreePreview);
}
