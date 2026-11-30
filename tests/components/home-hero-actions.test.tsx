// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import HomeHeroActions from '@/components/home/HomeHeroActions';

afterEach(cleanup);

const FREE_LESSON = '/courses/html-css-masterful/learn/lesson-1';

describe('Home hero actions', () => {
  it('opens the free lesson it is given for a visitor, with the catalogue as the primary action', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} />);

    expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' }).getAttribute('data-variant')).toBe('hero');
    expect(screen.getByRole('link', { name: 'ทดลองบทเรียนฟรี' }).getAttribute('href')).toBe(FREE_LESSON);
    expect(screen.getByText('บทเรียนทดลองเปิดดูได้โดยไม่ต้องสมัคร')).toBeTruthy();
    expect(screen.getByText('ชำระครั้งเดียว เรียนได้ตลอดชีพ')).toBeTruthy();
  });

  it('neither offers nor promises a free lesson when there is none to open', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={null} />);

    expect(screen.queryByRole('link', { name: 'ทดลองบทเรียนฟรี' })).toBeNull();
    expect(screen.queryByText('บทเรียนทดลองเปิดดูได้โดยไม่ต้องสมัคร')).toBeNull();
    expect(screen.getByText('ชำระครั้งเดียว เรียนได้ตลอดชีพ')).toBeTruthy();
  });

  it('does not pitch a free lesson or sign-up facts to a learner, and leaves the primary action to the continue bar', () => {
    render(<HomeHeroActions forVisitor={false} freeLessonHref={null} />);

    expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' }).getAttribute('data-variant')).toBe('heroOutline');
    expect(screen.queryByRole('link', { name: 'ทดลองบทเรียนฟรี' })).toBeNull();
    expect(screen.queryByText('บทเรียนทดลองเปิดดูได้โดยไม่ต้องสมัคร')).toBeNull();
  });

  it('says the courses are on sale while a promotion runs', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} onSale />);

    expect(screen.getByRole('link', { name: 'ดูคอร์สลดราคา' }).getAttribute('href')).toBe('/courses');
    expect(screen.queryByRole('link', { name: 'ดูคอร์สทั้งหมด' })).toBeNull();
  });
});
