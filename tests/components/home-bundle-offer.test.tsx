// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import HomeBundleOffer from '@/components/home/HomeBundleOffer';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';

afterEach(cleanup);

const COURSES = [
  ['html-css-masterful', 'HTML CSS Masterful', 92],
  ['javascript-mastery', 'JavaScript Mastery', 55],
  ['figma-to-code', 'Figma to Code', 19],
] as const;
const bundle = {
  id: 'b1',
  title: 'Ultimate Pack',
  decisionFacts: deriveBundleDecisionFacts({
    slug: 'ultimate-pack',
    price: 2990,
    courses: COURSES.map(([slug, title, lessonCount], orderIndex) => ({ id: slug, slug, title, orderIndex, regularPrice: 2500, lessonCount })),
  }, { now: new Date('2026-12-26T05:00:00.000Z') }),
} as unknown as PublishedBundle;

const offer = (coversEveryCourse: boolean, shown: string[]) => (
  <HomeBundleOffer bundle={bundle} covers={new Map()} coversEveryCourse={coversEveryCourse} shownSlugs={new Set(shown)} />
);

describe('Home bundle offer', () => {
  it('prices every course together and names only the course without a card above', () => {
    render(offer(true, ['html-css-masterful', 'javascript-mastery']));

    expect(screen.getByRole('group', { name: 'ครบทั้ง 3 คอร์สในราคาเดียว' }).textContent).toContain('166 บทเรียน รวมคอร์ส Figma to Code จ่ายครั้งเดียว');
    expect(screen.getByRole('group', { name: 'ราคาชุดคอร์ส ฿2,990 ซื้อแยกวันนี้ ฿7,500' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ดูชุดคอร์สนี้' }).getAttribute('href')).toBe('/bundles/ultimate-pack');
  });

  it('pictures the courses with their uploaded covers', () => {
    const covers = new Map<string, string | null>(COURSES.map(([slug]) => [slug, `https://milerdev.b-cdn.net/courses/${slug}.webp`]));
    const { container } = render(
      <HomeBundleOffer bundle={bundle} covers={covers} coversEveryCourse shownSlugs={new Set()} />,
    );

    const pictures = [...container.querySelectorAll('img')].map((image) => decodeURIComponent(image.getAttribute('src') ?? ''));
    expect(pictures).toHaveLength(COURSES.length);
    COURSES.forEach(([slug], index) => expect(pictures[index]).toContain(`/courses/${slug}.webp`));
  });

  it('does not claim every course, or list a long set of names, when that is not so', () => {
    render(offer(false, []));

    const card = screen.getByRole('group', { name: '3 คอร์สในราคาเดียว' });
    expect(card.textContent).not.toContain('ครบทั้ง');
    expect(card.textContent).not.toContain('รวมคอร์ส');
  });
});
