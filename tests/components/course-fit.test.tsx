// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import CourseFit, { hasCourseFitContent, splitOutcome, type CourseFitContent } from '@/components/course/CourseFit';

const empty: CourseFitContent = { learningOutcomes: null, targetAudience: null, prerequisites: null, prerequisiteCourse: null };

describe('CourseFit', () => {
  it('shows each outcome as a tile, then who the course suits and what to know first, with the course to take first', () => {
    render(
      <CourseFit
        content={{
          learningOutcomes: ['Responsive Design: ทำเว็บให้แสดงผลได้ดีทุกจอ', 'สร้างเว็บแอปที่ใส่พอร์ตได้'],
          targetAudience: ['คนที่อยากเริ่มสาย Front-end'],
          prerequisites: ['เขียน JavaScript พื้นฐานได้'],
          prerequisiteCourse: { title: 'JavaScript Mastery', slug: 'javascript-mastery' },
        }}
      />,
    );

    const outcomeTiles = [...screen.getByRole('list', { name: 'สิ่งที่คุณจะได้เรียนรู้' }).children];
    expect(outcomeTiles.map((tile) => tile.textContent)).toEqual([
      'Responsive Designทำเว็บให้แสดงผลได้ดีทุกจอ',
      'สร้างเว็บแอปที่ใส่พอร์ตได้',
    ]);
    const fitTiles = [...screen.getByRole('list', { name: 'ความเหมาะสมและพื้นฐานก่อนเรียน' }).children];
    expect(fitTiles.map((tile) => tile.textContent)).toEqual([
      expect.stringContaining('เหมาะกับคนที่อยากเริ่มสาย Front-end'),
      expect.stringContaining('ควรรู้ก่อนเรียนเขียน JavaScript พื้นฐานได้'),
    ]);
    expect(screen.getByText('Responsive Design').tagName).toBe('STRONG');
    expect(screen.getByRole('heading', { level: 3, name: 'เหมาะกับ' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /เริ่มที่ JavaScript Mastery/ }).getAttribute('href')).toBe('/courses/javascript-mastery');
  });

  it('leaves out a group without content instead of filling it in (ADR 0005)', () => {
    render(<CourseFit content={{ ...empty, learningOutcomes: ['ใช้ Hooks ได้'] }} />);

    expect(screen.queryAllByRole('heading')).toHaveLength(0);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['ใช้ Hooks ได้']);
  });

  it('shows what to know first when only the course to take first is set', () => {
    render(<CourseFit content={{ ...empty, prerequisiteCourse: { title: 'JavaScript Mastery', slug: 'javascript-mastery' } }} />);

    expect(screen.getByRole('heading', { level: 3, name: 'ควรรู้ก่อนเรียน' })).toBeTruthy();
    expect(screen.getAllByRole('list')).toHaveLength(1);
  });

  it('reports whether there is anything to show, so the page can keep the description section', () => {
    expect(hasCourseFitContent(empty)).toBe(false);
    expect(hasCourseFitContent({ ...empty, learningOutcomes: [] })).toBe(false);
    expect(hasCourseFitContent({ ...empty, targetAudience: ['มือใหม่'] })).toBe(true);
    expect(hasCourseFitContent({ ...empty, prerequisiteCourse: { title: 'JS', slug: 'js' } })).toBe(true);
  });
});

describe('splitOutcome', () => {
  it('reads "title: what it means" as a title and its detail, and keeps any other line whole', () => {
    expect(splitOutcome('พื้นฐาน HTML : เขียนโค้ดอย่างถูกต้อง')).toEqual({ title: 'พื้นฐาน HTML', detail: 'เขียนโค้ดอย่างถูกต้อง' });
    expect(splitOutcome('ใช้ Hooks ได้')).toEqual({ title: 'ใช้ Hooks ได้', detail: null });
    // A colon late in a long sentence is not a title.
    const long = 'เข้าใจวิธีวางโครงสร้างหน้าเว็บทั้งหมดตั้งแต่ส่วนหัวจนถึงส่วนท้ายของหน้าอย่างเป็นระบบ: ตัวอย่าง';
    expect(splitOutcome(long)).toEqual({ title: long, detail: null });
    expect(splitOutcome('เริ่มเรียน 10:30 น.')).toEqual({ title: 'เริ่มเรียน 10:30 น.', detail: null });
  });
});
