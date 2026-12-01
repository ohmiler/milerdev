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
    expect(screen.getByRole('link', { name: 'ดูบทเรียนแรกฟรี' }).getAttribute('href')).toBe(FREE_LESSON);
    expect(screen.getByText('ชำระครั้งเดียว เรียนได้ตลอดชีพ')).toBeTruthy();
    expect(screen.getByText('ใบรับรองเมื่อเรียนครบ')).toBeTruthy();
  });

  it('leads the facts with the verified rating when there is one', () => {
    const { rerender } = render(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} rating={{ averageRating: 5, reviewCount: 13 }} />);

    const facts = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(facts[0]).toBe('5.0 จาก 13 รีวิวที่ยืนยันแล้ว');

    rerender(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} rating={null} />);
    expect(screen.queryByText(/รีวิวที่ยืนยันแล้ว/)).toBeNull();
  });

  it('offers no free lesson when there is none to open', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={null} />);

    expect(screen.queryByRole('link', { name: 'ดูบทเรียนแรกฟรี' })).toBeNull();
    expect(screen.getByText('ชำระครั้งเดียว เรียนได้ตลอดชีพ')).toBeTruthy();
  });

  it('does not pitch a free lesson or buying facts to a learner, and leaves the primary action to the continue bar', () => {
    render(<HomeHeroActions forVisitor={false} freeLessonHref={null} rating={{ averageRating: 5, reviewCount: 13 }} />);

    expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' }).getAttribute('data-variant')).toBe('heroOutline');
    expect(screen.queryByRole('link', { name: 'ดูบทเรียนแรกฟรี' })).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('says the courses are on sale while a promotion runs', () => {
    render(<HomeHeroActions forVisitor freeLessonHref={FREE_LESSON} onSale />);

    expect(screen.getByRole('link', { name: 'ดูคอร์สลดราคา' }).getAttribute('href')).toBe('/courses');
    expect(screen.queryByRole('link', { name: 'ดูคอร์สทั้งหมด' })).toBeNull();
  });
});
