import { describe, expect, it } from 'vitest';

import { deriveCourseDecisionFacts, type CourseDecisionSource } from '@/lib/commerce/course-decision-facts';
import { describeHomeCatalog } from '@/lib/home/catalog-facts';

const NOW = new Date('2026-12-01T10:00:00.000Z');

function course(overrides: Partial<CourseDecisionSource> = {}) {
  return deriveCourseDecisionFacts({ slug: 'c', regularPrice: 2500, lessonCount: 10, freePreviewCount: 5, ...overrides }, { now: NOW });
}

describe('Home catalog facts', () => {
  it('counts the courses with lessons and their lessons, as the hero states them', () => {
    // Production on 2026-12-01: four courses, 208 lessons, five free lessons each.
    const facts = describeHomeCatalog([
      course({ lessonCount: 92 }),
      course({ lessonCount: 55 }),
      course({ lessonCount: 42 }),
      course({ lessonCount: 19 }),
      course({ lessonCount: 0 }),
    ]);

    expect(facts).toMatchObject({ courseCount: 4, lessonCount: 208, freePreviewEach: 5 });
  });

  it('gives a per-course free preview count only when every course offers the same number', () => {
    expect(describeHomeCatalog([course({ freePreviewCount: 5 }), course({ freePreviewCount: 3 })]).freePreviewEach).toBe(0);
    expect(describeHomeCatalog([course({ freePreviewCount: 0 })]).freePreviewEach).toBe(0);
  });

  it('finds the lowest price a visitor pays today, promotions included, and ignores free courses', () => {
    const facts = describeHomeCatalog([
      course({ regularPrice: 2500, promotion: { price: 1250, startsAt: null, endsAt: null } }),
      course({ regularPrice: 1590, promotion: { price: 795, startsAt: null, endsAt: null } }),
      course({ regularPrice: 0 }),
    ]);

    expect(facts.lowestPriceFormatted).toBe(course({ regularPrice: 795 }).price.effectiveFormatted);
  });

  it('has nothing to say about an empty catalog', () => {
    expect(describeHomeCatalog([])).toEqual({ courseCount: 0, lessonCount: 0, freePreviewEach: 0, lowestPriceFormatted: null });
  });
});
