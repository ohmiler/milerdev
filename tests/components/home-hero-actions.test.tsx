// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import HomeHeroActions, { HOME_HERO_ACTIONS_ID } from '@/components/home/HomeHeroActions';

afterEach(cleanup);

const FREE_LESSON = '/courses/html-css-masterful/learn/lesson-1';

const stats = () => screen.queryAllByRole('term').map((term) => ({
  label: term.textContent,
  value: term.parentElement?.querySelector('dd')?.textContent,
}));

describe('Home hero actions', () => {
  it('opens the free lesson it is given for a visitor, with the catalogue as the primary action', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} />);

    expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' }).getAttribute('data-variant')).toBe('brand');
    expect(screen.getByRole('link', { name: 'ดูบทเรียนจริงฟรี' }).getAttribute('href')).toBe(FREE_LESSON);
  });

  it('shows the channel numbers, then the verified rating when there is one', () => {
    const { rerender } = render(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} rating={{ averageRating: 5, reviewCount: 13 }} />);

    expect(stats()).toEqual([
      { label: 'ผู้ติดตามบน YouTube', value: '200,000+' },
      { label: 'คลิปสอนบน YouTube', value: '3,800+' },
      { label: 'จาก 13 รีวิวที่ยืนยันแล้ว', value: '5.0' },
    ]);

    rerender(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} rating={null} />);
    expect(stats().map((stat) => stat.value)).toEqual(['200,000+', '3,800+']);
    expect(screen.queryByText(/รีวิวที่ยืนยันแล้ว/)).toBeNull();
  });

  it('offers no free lesson when there is none to open', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={null} />);

    expect(screen.queryByRole('link', { name: 'ดูบทเรียนจริงฟรี' })).toBeNull();
    expect(stats()).toHaveLength(2);
  });

  it('does not pitch a free lesson or the numbers to a learner, and leaves the primary action to the continue bar', () => {
    render(<HomeHeroActions forVisitor={false} freeLessonHref={null} rating={{ averageRating: 5, reviewCount: 13 }} />);

    expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' }).getAttribute('data-variant')).toBe('inverseOutline');
    expect(screen.queryByRole('link', { name: 'ดูบทเรียนจริงฟรี' })).toBeNull();
    expect(stats()).toEqual([]);
  });

  it('says the courses are on sale while a promotion runs', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} onSale />);

    expect(screen.getByRole('link', { name: 'ดูคอร์สลดราคา' }).getAttribute('href')).toBe('/courses');
    expect(screen.queryByRole('link', { name: 'ดูคอร์สทั้งหมด' })).toBeNull();
  });

  it('marks its buttons so the mobile price bar can wait until they scroll away', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} onSale />);

    const group = document.getElementById(HOME_HERO_ACTIONS_ID);
    expect(group?.contains(screen.getByRole('link', { name: 'ดูคอร์สลดราคา' }))).toBe(true);
    expect(group?.contains(screen.getByRole('link', { name: 'ดูบทเรียนจริงฟรี' }))).toBe(true);
  });
});
