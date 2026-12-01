import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn() }));

import { orderCarouselReviews, pickHomeReviews, readsAsTestimonial } from '@/lib/home/proof';

const PATH = ['html-css', 'javascript', 'react'];

function candidate(id: string, reviewerKey: string, courseSlug: string) {
  return { id, reviewerKey, courseSlug };
}

describe('Home review picking', () => {
  it('shows each learner once, even when one learner wrote the best reviews of every course', () => {
    // The production case on 2026-11-30: the three newest reviews were all by one learner.
    const picked = pickHomeReviews([
      candidate('a-react', 'user:a', 'react'),
      candidate('a-js', 'user:a', 'javascript'),
      candidate('a-figma', 'user:a', 'figma'),
      candidate('b-html', 'user:b', 'html-css'),
      candidate('c-html', 'user:c', 'html-css'),
      candidate('d-js', 'user:d', 'javascript'),
    ], PATH);

    const reviewers = picked.map((review) => review.reviewerKey);
    expect(new Set(reviewers).size).toBe(reviewers.length);
    expect(picked).toHaveLength(3);
  });

  it('starts with the first course of the path, then spreads across courses before repeating one', () => {
    const picked = pickHomeReviews([
      candidate('figma-1', 'user:a', 'figma'),
      candidate('react-1', 'user:b', 'react'),
      candidate('html-1', 'user:c', 'html-css'),
      candidate('html-2', 'user:d', 'html-css'),
      candidate('js-1', 'user:e', 'javascript'),
    ], PATH);

    expect(picked.map((review) => review.id)).toEqual(['html-1', 'js-1', 'react-1']);
  });

  it('orders courses outside the path by their best review', () => {
    const picked = pickHomeReviews([
      candidate('figma-1', 'user:a', 'figma'),
      candidate('vue-1', 'user:b', 'vue'),
      candidate('figma-2', 'user:c', 'figma'),
    ], PATH);

    expect(picked.map((review) => review.id)).toEqual(['figma-1', 'vue-1', 'figma-2']);
  });

  it('skips a learner already shown and takes the next learner in the same course', () => {
    const picked = pickHomeReviews([
      candidate('html-a', 'user:a', 'html-css'),
      candidate('js-a', 'user:a', 'javascript'),
      candidate('js-b', 'user:b', 'javascript'),
    ], PATH);

    expect(picked.map((review) => review.id)).toEqual(['html-a', 'js-b']);
  });

  it('shows fewer reviews rather than repeat a learner', () => {
    const picked = pickHomeReviews([
      candidate('html-a', 'user:a', 'html-css'),
      candidate('js-a', 'user:a', 'javascript'),
      candidate('react-a', 'user:a', 'react'),
    ], PATH);

    expect(picked.map((review) => review.id)).toEqual(['html-a']);
  });

  it('returns nothing for no candidates', () => {
    expect(pickHomeReviews([], PATH)).toEqual([]);
  });
});

describe('reviews quoted on Home and the sale page', () => {
  it("quotes a learner's experience, not a question to the instructor or a word or two", () => {
    // Production reviews on 2026-12-01.
    expect(readsAsTestimonial('จาร์โอม สอนหมดเลยครับ ตั้งแต่พื้นฐานผมพึ่งเริ่มสนใจแล้วเรียนดูสุดยอดเลยครับ เขียนได้จริงไม่ได้ยากอย่างที่คิดไว้')).toBe(true);
    expect(readsAsTestimonial('สอนดีมากครับ มีสอนเชื่อม database ไหมคับ')).toBe(false);
    expect(readsAsTestimonial('เป็นคอร์สที่ดีครับ')).toBe(false);
    expect(readsAsTestimonial('ชอบ')).toBe(false);
  });

  it('keeps a testimonial that asks a question along the way', () => {
    expect(readsAsTestimonial('ผมเคยเรียนที่อื่นแต่ก็ยังมีคำถามว่าแล้วจะนำไปใช้ยังไง?? แต่พอมาเรียนกับจารย์โอม มันปลดล็อคเลยครับ')).toBe(true);
    expect(readsAsTestimonial('เนื้อหาครบมากครับ อยากทราบว่าจะมีคอร์ส Next.js ต่อจากนี้ไหมครับ?')).toBe(false);
  });
});

describe('Home review carousel order', () => {
  it('keeps every review and never shows the same learner twice in a row', () => {
    // Production on 2026-12-01: one learner reviewed all four courses; five learners in all.
    const ordered = orderCarouselReviews([
      candidate('w-react', 'user:w', 'react'),
      candidate('w-js', 'user:w', 'javascript'),
      candidate('w-figma', 'user:w', 'figma'),
      candidate('w-html', 'user:w', 'html-css'),
      candidate('f-html', 'user:f', 'html-css'),
      candidate('p-html', 'user:p', 'html-css'),
      candidate('k-js', 'user:k', 'javascript'),
      candidate('k-html', 'user:k', 'html-css'),
    ], PATH);

    expect(ordered.map((review) => review.id).sort()).toEqual(['f-html', 'k-html', 'k-js', 'p-html', 'w-figma', 'w-html', 'w-js', 'w-react']);
    for (let index = 1; index < ordered.length; index += 1) {
      expect(ordered[index].reviewerKey, `position ${index}`).not.toBe(ordered[index - 1].reviewerKey);
    }
  });

  it("places a learner's reviews next to each other only when nothing else is left", () => {
    const ordered = orderCarouselReviews([
      candidate('a1', 'user:a', 'html-css'),
      candidate('a2', 'user:a', 'javascript'),
      candidate('a3', 'user:a', 'react'),
    ], PATH);

    expect(ordered).toHaveLength(3);
  });
});
