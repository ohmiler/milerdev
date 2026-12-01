import { describe, expect, it } from 'vitest';

import { freePreviewsLeadTheCourse, readCourseChapters } from '@/lib/courses/course-chapters';

const lesson = (sectionId: string | null, sectionTitle: string | null, videoDuration: number | null, isFreePreview = false) => (
  { sectionId, sectionTitle, videoDuration, isFreePreview }
);

describe('course chapters', () => {
  it('groups lessons by section in learning order, with each chapter\'s length, and marks the workshops', () => {
    const chapters = readCourseChapters([
      lesson('html', 'เริ่มต้นและ HTML', 69),
      lesson('html', 'เริ่มต้นและ HTML', 271),
      lesson('w1', 'Workshop 1 · หน้าเว็บแบบ Landing Page', 600),
      lesson('w1', 'Workshop 1 · หน้าเว็บแบบ Landing Page', null),
      lesson('end', 'ปิดท้าย', 218),
    ]);

    expect(chapters.map(({ title, durationSeconds, isWorkshop, items }) => ({ title, durationSeconds, isWorkshop, count: items.length }))).toEqual([
      { title: 'เริ่มต้นและ HTML', durationSeconds: 340, isWorkshop: false, count: 2 },
      { title: 'Workshop 1 · หน้าเว็บแบบ Landing Page', durationSeconds: 600, isWorkshop: true, count: 2 },
      { title: 'ปิดท้าย', durationSeconds: 218, isWorkshop: false, count: 1 },
    ]);
    // Numbering stays continuous across chapters.
    expect(chapters[2].items[0].index).toBe(4);
  });

  it('does not take a word that only contains "workshop" for a workshop', () => {
    expect(readCourseChapters([lesson('a', 'Workshops ที่ผ่านมา', 60)])[0].isWorkshop).toBe(false);
    expect(readCourseChapters([lesson('b', 'mini WORKSHOP', 60)])[0].isWorkshop).toBe(true);
  });

  it('says the free previews are the first lessons only when no locked lesson comes before one', () => {
    expect(freePreviewsLeadTheCourse([lesson(null, null, 1, true), lesson(null, null, 1, true), lesson(null, null, 1)])).toBe(true);
    expect(freePreviewsLeadTheCourse([lesson(null, null, 1), lesson(null, null, 1, true)])).toBe(false);
    expect(freePreviewsLeadTheCourse([lesson(null, null, 1)])).toBe(false);
  });
});
