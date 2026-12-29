import { describe, expect, it } from 'vitest';

import { deriveCourseDecisionFacts, type CourseDecisionSource } from '@/lib/commerce/course-decision-facts';
import { describeTimeLeft, earliestPromotionEnd, formatPromotionEnd, summarizeSitePromotion } from '@/lib/courses/promotion-display';

const NOW = new Date('2026-12-01T10:00:00.000Z');
// 31 Dec 2026 23:59 in Bangkok.
const END = new Date('2026-12-31T16:59:00.000Z');

function course(regularPrice: number, promoPrice: number | null, overrides: Partial<CourseDecisionSource> = {}) {
  return deriveCourseDecisionFacts({
    slug: `course-${regularPrice}-${promoPrice}`,
    regularPrice,
    promotion: promoPrice === null ? null : { price: promoPrice, startsAt: new Date('2026-11-30T17:00:00.000Z'), endsAt: END },
    lessonCount: 10,
    ...overrides,
  }, { now: NOW });
}

describe('site promotion summary', () => {
  it('says every course is discounted by the same percent, until the promotion ends', () => {
    // The December 2026 promotion: every course at half price.
    const summary = summarizeSitePromotion([course(2500, 1250), course(2500, 1250), course(1590, 795), course(1590, 795)]);

    expect(summary).toEqual({ label: 'ลด 50% ทุกคอร์ส', maxDiscountPercent: 50, endsAt: END.toISOString() });
  });

  it('gives the largest discount when every course is discounted by different amounts', () => {
    expect(summarizeSitePromotion([course(2000, 1000), course(1000, 400)])?.label).toBe('ลดทุกคอร์ส สูงสุด 60%');
  });

  it('does not say "every course" when some courses for sale keep their regular price', () => {
    expect(summarizeSitePromotion([course(2000, 1000), course(1000, null)])?.label).toBe('คอร์สลดราคา สูงสุด 50%');
  });

  it('ignores free courses and courses not ready for sale when deciding "every course"', () => {
    const summary = summarizeSitePromotion([course(2000, 1000), course(0, null), course(1500, null, { lessonCount: 0 })]);

    expect(summary?.label).toBe('ลด 50% ทุกคอร์ส');
  });

  it('is null when nothing is discounted, or the promotion has not started or has ended', () => {
    expect(summarizeSitePromotion([course(2000, null)])).toBeNull();
    expect(summarizeSitePromotion([])).toBeNull();
    expect(summarizeSitePromotion([course(2000, 1000, {
      promotion: { price: 1000, startsAt: new Date('2027-01-01T00:00:00.000Z'), endsAt: null },
    })])).toBeNull();
    expect(summarizeSitePromotion([course(2000, 1000, {
      promotion: { price: 1000, startsAt: null, endsAt: new Date('2026-11-30T00:00:00.000Z') },
    })])).toBeNull();
  });

  it('ends at the earliest end date, and gives none when any discounted course has no end', () => {
    const early = new Date('2026-12-15T16:59:00.000Z');
    const withEarlyEnd = course(1000, 500, { promotion: { price: 500, startsAt: null, endsAt: early } });
    const withoutEnd = course(1000, 500, { promotion: { price: 500, startsAt: null, endsAt: null } });

    expect(summarizeSitePromotion([course(2000, 1000), withEarlyEnd])?.endsAt).toBe(early.toISOString());
    expect(summarizeSitePromotion([course(2000, 1000), withoutEnd])?.endsAt).toBeNull();
  });
});

describe('promotion end and time left', () => {
  it('finds the first end among promotions, also when some have none', () => {
    const early = '2026-12-15T16:59:00.000Z';

    expect(earliestPromotionEnd([null, END.toISOString(), undefined, early])).toBe(early);
    expect(earliestPromotionEnd([null, undefined])).toBeNull();
    expect(earliestPromotionEnd([])).toBeNull();
  });

  it('prints the end date in Thai time, so 23:59 on the 31st is not the 1st', () => {
    expect(formatPromotionEnd(END.toISOString())).toBe('31 ธ.ค.');
  });

  it('counts down in days, then hours, then minutes', () => {
    const day = 24 * 60 * 60 * 1000;
    expect(describeTimeLeft(30 * day + 5 * 60 * 60 * 1000, 'days')).toBe('เหลือ 30 วัน');
    expect(describeTimeLeft(5 * 60 * 60 * 1000 + 30 * 60 * 1000, 'days')).toBe('เหลือ 5 ชั่วโมง');
    expect(describeTimeLeft(20 * 1000, 'days')).toBe('เหลือ 1 นาที');
  });

  it('shows days and hours, then hours, minutes and seconds on the last day', () => {
    const hour = 60 * 60 * 1000;
    expect(describeTimeLeft(2 * 24 * hour + 5 * hour + 59 * 60 * 1000, 'full')).toBe('เหลือ 2 วัน 5 ชั่วโมง');
    expect(describeTimeLeft(3 * hour + 4 * 60 * 1000 + 5 * 1000, 'full')).toBe('เหลือ 3 ชั่วโมง 4 นาที 5 วินาที');
  });

  it('is null once the end has passed', () => {
    expect(describeTimeLeft(0, 'days')).toBeNull();
    expect(describeTimeLeft(-1, 'full')).toBeNull();
    expect(describeTimeLeft(Number.NaN, 'full')).toBeNull();
  });
});
