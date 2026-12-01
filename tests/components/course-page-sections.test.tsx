// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { COURSE_FAQ_ITEMS, FAQ_CATEGORIES } from '@/app/faq/faq-data';
import CourseFAQ from '@/components/course/CourseFAQ';
import { FounderInstructorCard } from '@/components/course/CourseInstructorCard';
import CoursePathSection from '@/components/course/CoursePathSection';
import CourseProjects from '@/components/course/CourseProjects';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { readCourseChapters } from '@/lib/courses/course-chapters';
import type { CoursePathStep } from '@/lib/courses/course-path';

afterEach(cleanup);

const step = (slug: string, title: string, current = false): CoursePathStep => ({
  slug, title, thumbnailUrl: null, lessonCount: 55, durationSeconds: 24_600, step: `ขั้น ${title}`, current,
});

const bundle: PublishedBundle = {
  id: 'pack',
  slug: 'pack',
  title: 'Ultimate Frontend Mastery Pack',
  description: null,
  decisionFacts: deriveBundleDecisionFacts({
    slug: 'pack',
    price: 2990,
    courses: ['html', 'js', 'react', 'figma'].map((slug, index) => ({ id: slug, title: slug, slug, orderIndex: index, regularPrice: 2500, lessonCount: 50 })),
  }, { now: new Date('2026-12-01T10:00:00Z') }),
};

describe('course page closing section', () => {
  it('marks this course on the path without linking to it, and leads to the next step and the bundle', () => {
    const html = step('html', 'HTML CSS Masterful', true);
    const js = step('js', 'JavaScript Mastery');
    render(<CoursePathSection path={{ steps: [html, js], next: js }} bundle={bundle} covers={new Map()} publishedCount={4} />);

    expect(screen.getByRole('heading', { level: 2, name: 'จบคอร์สนี้แล้ว ไปต่อ JavaScript Mastery' })).toBeTruthy();
    const current = screen.getByRole('heading', { level: 3, name: 'HTML CSS Masterful' }).closest('[aria-current="page"]') as HTMLElement;
    expect(within(current).getByText('คอร์สนี้')).toBeTruthy();
    expect(current.closest('a')).toBeNull();
    expect(screen.getByRole('link', { name: /JavaScript Mastery/ }).getAttribute('href')).toBe('/courses/js');
    expect(screen.getAllByText('55 บทเรียน · 6 ชม. 50 นาที')).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 3, name: 'Ultimate Frontend Mastery Pack' })).toBeTruthy();
    expect(screen.getByText('ครบทุกคอร์สในราคาเดียว')).toBeTruthy();
  });

  it('offers the bundle alone for a course off the path, and nothing when there is neither', () => {
    const { container, rerender } = render(<CoursePathSection path={null} bundle={bundle} covers={new Map()} publishedCount={5} />);
    expect(screen.getByRole('heading', { level: 2, name: 'เรียนคอร์สนี้พร้อมคอร์สอื่นในราคาเดียว' })).toBeTruthy();
    expect(screen.getByText('4 คอร์สในราคาเดียว')).toBeTruthy();

    rerender(<CoursePathSection path={null} bundle={null} covers={new Map()} publishedCount={5} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('course projects', () => {
  it('shows each workshop chapter with its length and the lessons it walks through', () => {
    const workshops = readCourseChapters([
      { title: 'Navigation Bar', videoDuration: 860, isFreePreview: false, sectionId: 'w1', sectionTitle: 'Workshop 1 · หน้าเว็บแบบ Landing Page' },
      { title: 'Banner', videoDuration: 406, isFreePreview: false, sectionId: 'w1', sectionTitle: 'Workshop 1 · หน้าเว็บแบบ Landing Page' },
    ]).filter((chapter) => chapter.isWorkshop);
    render(<CourseProjects workshops={workshops} />);

    expect(screen.getByRole('heading', { level: 3, name: 'Workshop 1 · หน้าเว็บแบบ Landing Page' })).toBeTruthy();
    expect(screen.getByText('2 บท · 21 นาที')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: /หัวข้อใน Workshop 1/ })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Navigation Bar', 'Banner']);
  });
});

describe('course page instructor and questions', () => {
  it('introduces the founder for a course with no instructor assigned, with the channel numbers', () => {
    render(<FounderInstructorCard />);

    expect(screen.getByRole('heading', { level: 3, name: 'ปฏิภาณ เพ็งเภา (จารย์โอม)' })).toBeTruthy();
    expect(screen.getByText('190,000+')).toBeTruthy();
    const channel = screen.getByRole('link', { name: 'ช่อง YouTube' });
    expect(channel.getAttribute('target')).toBe('_blank');
    expect(channel.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('link', { name: 'รู้จัก MilerDev' }).getAttribute('href')).toBe('/about');
  });

  it('answers the questions asked before buying with the FAQ page\'s own words, the first one open', () => {
    const answers = new Map(FAQ_CATEGORIES.flatMap((category) => category.items).map((item) => [item.q, item.a]));
    for (const item of COURSE_FAQ_ITEMS) expect(item.a).toBe(answers.get(item.q));
    expect(COURSE_FAQ_ITEMS).toHaveLength(7);

    render(<CourseFAQ items={COURSE_FAQ_ITEMS} />);
    expect(screen.getByRole('button', { name: COURSE_FAQ_ITEMS[0].q }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: COURSE_FAQ_ITEMS[1].q }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' }).getAttribute('href')).toBe('/courses');
  });
});
