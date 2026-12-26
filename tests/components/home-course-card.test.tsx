// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import HomeCourseCard from '@/components/home/HomeCourseCard';
import { deriveCourseDecisionFacts, type CourseDecisionSource } from '@/lib/commerce/course-decision-facts';

afterEach(cleanup);

const NOW = new Date('2026-12-26T05:00:00.000Z');
const facts = (overrides: Partial<CourseDecisionSource> = {}) => deriveCourseDecisionFacts({
  slug: 'html-css-masterful',
  regularPrice: '2500.00',
  promotion: { price: '1250.00', startsAt: new Date('2026-12-01T00:00:00.000Z'), endsAt: new Date('2026-12-31T16:59:59.000Z') },
  lessonCount: 92,
  knownDurationSeconds: 29940,
  freePreviewCount: 5,
  ...overrides,
}, { now: NOW });
const course = { title: 'HTML CSS Masterful', slug: 'html-css-masterful', description: 'คำอธิบายคอร์ส', thumbnailUrl: null };
const FREE_LESSON = '/courses/html-css-masterful/learn/lesson-1';

describe('Home course card', () => {
  it('says what the learner can make, what it costs today and until when', () => {
    render(<HomeCourseCard {...course} decisionFacts={facts()} eyebrow="เริ่มที่นี่" freeLessonHref={FREE_LESSON} />);

    expect(screen.getByRole('heading', { level: 3, name: 'HTML CSS Masterful' })).toBeTruthy();
    expect(screen.getByText('เริ่มที่นี่')).toBeTruthy();
    expect(screen.getByText(/ทำหน้าเว็บให้สวยทั้งบนคอมและมือถือ/)).toBeTruthy();
    expect(screen.getByText('92 บทเรียน · 8 ชม. 19 นาที')).toBeTruthy();
    const price = screen.getByRole('group', { name: 'ราคาพิเศษ ฿1,250 จาก ฿2,500 ลด 50%' });
    expect(within(price).getByText('ลด 50% ถึง 31 ธ.ค.')).toBeTruthy();
  });

  it('opens the course from the card and the first free lesson from a link of its own', () => {
    render(<HomeCourseCard {...course} decisionFacts={facts()} freeLessonHref={FREE_LESSON} />);

    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/courses/html-css-masterful', FREE_LESSON]);
    expect(screen.getByRole('link', { name: 'ดูฟรี 5 บท จาก HTML CSS Masterful' }).textContent).toBe('ดูฟรี 5 บท');
  });

  it('shows one plain price without a promotion, and no free lesson when the course has none', () => {
    render(<HomeCourseCard {...course} decisionFacts={facts({ promotion: null, freePreviewCount: 0 })} freeLessonHref={null} />);

    expect(within(screen.getByRole('group', { name: 'ราคา ฿2,500' })).queryByText(/ลด/)).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('never prices a course that is not ready, and says a free course is free', () => {
    const { rerender } = render(<HomeCourseCard {...course} decisionFacts={facts({ lessonCount: 0 })} />);
    expect(screen.getByText('ยังไม่เปิดลงทะเบียน')).toBeTruthy();
    expect(screen.queryByText(/฿/)).toBeNull();

    rerender(<HomeCourseCard {...course} decisionFacts={facts({ regularPrice: '0', promotion: null })} />);
    expect(screen.getByText('ฟรี')).toBeTruthy();
  });

  it('shows the cover uploaded for the course, the same one its own page shows', () => {
    const cover = 'https://milerdev.b-cdn.net/courses/html-css.webp';
    const { container, rerender } = render(<HomeCourseCard {...course} thumbnailUrl={cover} decisionFacts={facts()} />);
    expect(decodeURIComponent(container.querySelector('img')?.getAttribute('src') ?? '')).toContain(cover);

    rerender(<HomeCourseCard {...course} thumbnailUrl={null} decisionFacts={facts()} />);
    expect(container.querySelector('img')).toBeNull();
  });

  it('describes a course Home does not know with its own outcomes, then its description', () => {
    const other = { ...course, title: 'TypeScript', slug: 'typescript' };
    const { rerender } = render(<HomeCourseCard {...other} decisionFacts={facts({ slug: 'typescript' })} outcomes={['อ่าน type เป็น', 'แก้ error ได้']} />);
    expect(screen.getByText('อ่าน type เป็น · แก้ error ได้')).toBeTruthy();

    rerender(<HomeCourseCard {...other} decisionFacts={facts({ slug: 'typescript' })} />);
    expect(screen.getByText('คำอธิบายคอร์ส')).toBeTruthy();
  });
});
