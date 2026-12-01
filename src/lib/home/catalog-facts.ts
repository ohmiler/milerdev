// The catalog facts Home's hero and phone action bar state, computed from the courses it already read.
import type { CourseDecisionFacts } from '@/lib/commerce/course-decision-facts';

export type HomeCatalogFacts = {
  /** Published courses with lessons. */
  courseCount: number;
  lessonCount: number;
  /** Free preview lessons per course when every course offers the same number, else 0. */
  freePreviewEach: number;
  /** The cheapest price a visitor can pay today, or null when nothing is for sale. */
  lowestPriceFormatted: string | null;
};

export function describeHomeCatalog(facts: readonly CourseDecisionFacts[]): HomeCatalogFacts {
  const ready = facts.filter((course) => course.readiness === 'ready');
  const previewCounts = new Set(ready.map((course) => course.evidence.freePreviewCount));
  const lowest = ready
    .filter((course) => course.price.effective > 0)
    .reduce<CourseDecisionFacts | null>((cheapest, course) => (
      cheapest === null || course.price.effective < cheapest.price.effective ? course : cheapest
    ), null);

  return {
    courseCount: ready.length,
    lessonCount: ready.reduce((sum, course) => sum + course.evidence.lessonCount, 0),
    freePreviewEach: previewCounts.size === 1 ? [...previewCounts][0] : 0,
    lowestPriceFormatted: lowest?.price.effectiveFormatted ?? null,
  };
}
