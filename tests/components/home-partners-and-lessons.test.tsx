// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import HomeLessonPreview from '@/components/home/HomeLessonPreview';
import HomePartners from '@/components/home/HomePartners';
import { HOME_LESSON_SCREEN } from '@/lib/home/course-showcase';

afterEach(cleanup);

describe('Home partner logos', () => {
  it('names every organisation in two rows of four', () => {
    render(<HomePartners />);
    const section = screen.getByRole('region', { name: 'องค์กรและสถาบันที่เคยร่วมงานกับ MilerDev' });

    const logos = within(section).getAllByRole('img');
    expect(logos).toHaveLength(8);
    expect(logos.map((logo) => logo.getAttribute('alt'))).toContain('มหาวิทยาลัยเทคโนโลยีราชมงคลรัตนโกสินทร์');
    for (const logo of logos) expect(logo.getAttribute('alt')).not.toBe('');
  });
});

describe('Home lesson preview', () => {
  const preview = {
    courseTitle: 'HTML CSS Masterful',
    courseSlug: 'html-css-masterful',
    lessons: [
      { id: 'l1', title: 'Introduction', durationSeconds: 69, href: '/courses/html-css-masterful/learn/l1' },
      { id: 'l2', title: 'ติดตั้ง VScode และ Extensions', durationSeconds: 271, href: '/courses/html-css-masterful/learn/l2' },
      { id: 'l3', title: 'บทที่ยังไม่มีวิดีโอ', durationSeconds: null, href: '/courses/html-css-masterful/learn/l3' },
    ],
  };

  it('links every free lesson with its length, and opens the first from the picture', () => {
    render(<HomeLessonPreview preview={preview} />);
    const section = screen.getByRole('region', { name: 'เปิดบทเรียนจริงได้เลย ไม่ต้องสมัครสมาชิก' });

    const list = within(section).getByRole('list', { name: 'บทเรียนฟรีของ HTML CSS Masterful' });
    expect(within(list).getByRole('link', { name: /Introduction\s*1:09/ }).getAttribute('href')).toBe('/courses/html-css-masterful/learn/l1');
    expect(within(section).getByRole('link', { name: /ติดตั้ง VScode และ Extensions\s*4:31/ })).toBeTruthy();
    expect(within(section).getByRole('link', { name: 'บทที่ยังไม่มีวิดีโอ' })).toBeTruthy();
    expect(within(section).getByRole('link', { name: 'เปิดบทเรียน Introduction' }).getAttribute('href')).toBe('/courses/html-css-masterful/learn/l1');
  });

  it('opens the lesson its picture shows while that lesson is free', () => {
    const pictured = { id: HOME_LESSON_SCREEN.lessonId, title: 'HTML คืออะไร', durationSeconds: 395, href: `/courses/html-css-masterful/learn/${HOME_LESSON_SCREEN.lessonId}` };
    render(<HomeLessonPreview preview={{ ...preview, lessons: [...preview.lessons, pictured] }} />);

    const picture = screen.getByRole('link', { name: 'เปิดบทเรียน HTML คืออะไร' });
    expect(picture.getAttribute('href')).toBe(pictured.href);
    expect(within(picture).getByRole('img').getAttribute('alt')).toBe(HOME_LESSON_SCREEN.alt);
  });
});
