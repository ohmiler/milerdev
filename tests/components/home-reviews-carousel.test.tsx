// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import HomeReviews from '@/components/home/HomeReviews';
import type { HomeReview } from '@/lib/home/proof';

afterEach(cleanup);

const review = (id: string, reviewerName: string): HomeReview => ({
  id,
  rating: 5,
  comment: `รีวิวของ ${reviewerName} ที่เล่าว่าเรียนแล้วเข้าใจง่ายและทำเว็บได้จริง`,
  reviewerName,
  courseTitle: 'HTML CSS Masterful',
  courseSlug: 'html-css-masterful',
});

describe('Home review carousel', () => {
  it('lists every review once for assistive technology, and hides the copy that makes the loop seamless', () => {
    const { container } = render(<HomeReviews reviews={[review('a', 'Fame'), review('b', 'Patihan'), review('c', 'Watku')]} summary={{ averageRating: 5, reviewCount: 13 }} />);

    const list = screen.getByRole('list', { name: 'รีวิวจากผู้เรียน' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    const copy = container.querySelector('ul[aria-hidden="true"]') as HTMLElement;
    expect(copy.hasAttribute('inert')).toBe(true);
    expect(copy.querySelectorAll('li')).toHaveLength(3);
    expect(screen.getByText('รีวิวที่ยืนยันแล้ว · คะแนนเฉลี่ย 5.0 จาก 13 รีวิว')).toBeTruthy();
  });

  it('lets a visitor stop and restart the moving row', async () => {
    const user = userEvent.setup();
    const { container } = render(<HomeReviews reviews={[review('a', 'Fame'), review('b', 'Patihan')]} summary={null} />);

    const stop = screen.getByRole('button', { name: 'หยุดเลื่อนรีวิว' });
    expect(stop.getAttribute('aria-pressed')).toBe('false');
    await user.click(stop);

    const resume = screen.getByRole('button', { name: 'เลื่อนรีวิวต่อ' });
    expect(resume.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-paused="true"]')).toBeTruthy();
  });

  it('shows a single review as a still card, with no copy and no button', () => {
    const { container } = render(<HomeReviews reviews={[review('a', 'Fame')]} summary={null} />);

    expect(container.querySelector('ul[aria-hidden="true"]')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
