import { describe, expect, it } from 'vitest';

import { selectHomeFreeLessonPreview, type PublishedFreeLessonRow } from '@/lib/home/free-lesson';

describe('selectHomeFreeLessonPreview', () => {
  const courses = [
    { id: 'c-1', slug: 'intro', title: 'Intro Course', freePreviewCount: 0 },
    { id: 'c-2', slug: 'html-css', title: 'HTML CSS', freePreviewCount: 3 },
    { id: 'c-3', slug: 'js', title: 'JavaScript', freePreviewCount: 2 },
  ];

  const rows: PublishedFreeLessonRow[] = [
    { courseId: 'c-2', id: 'l-1', title: 'Lesson 1', videoDuration: 180 },
    { courseId: 'c-2', id: 'l-2', title: 'Lesson 2', videoDuration: 0 },
    { courseId: 'c-2', id: 'l-3', title: 'Lesson 3', videoDuration: null },
    { courseId: 'c-3', id: 'l-4', title: 'JS Lesson 1', videoDuration: 300 },
  ];

  it('picks the first candidate course with free preview lessons and respects limit', () => {
    const preview = selectHomeFreeLessonPreview(courses, rows, 2);

    expect(preview).toEqual({
      courseTitle: 'HTML CSS',
      courseSlug: 'html-css',
      lessons: [
        { id: 'l-1', title: 'Lesson 1', durationSeconds: 180, href: '/courses/html-css/learn/l-1' },
        { id: 'l-2', title: 'Lesson 2', durationSeconds: null, href: '/courses/html-css/learn/l-2' },
      ],
    });
  });

  it('returns null when no candidate course has free preview lessons', () => {
    expect(selectHomeFreeLessonPreview([courses[0]], rows)).toBeNull();
    expect(selectHomeFreeLessonPreview(courses, [])).toBeNull();
  });
});
