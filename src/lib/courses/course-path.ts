// The learning path and the bundle the course page closes with (ADR 0022).
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { pickHomeBundle } from '@/lib/home/bundle-offer';
import { describePathStep, HOME_LEARNING_PATH_SLUGS, planHomeCourses } from '@/lib/home/course-plan';

export type CoursePathCourse = {
  slug: string;
  title: string;
  thumbnailUrl: string | null;
  lessonCount: number;
  durationSeconds: number;
};

export type CoursePathStep = CoursePathCourse & {
  /** "ขั้นที่ 2 · ต่อจาก HTML CSS Masterful", the label Home shows. */
  step: string;
  current: boolean;
};

/**
 * The published learning path with this course marked, and the step after it. Null when the path is not
 * published or this course is not on it.
 */
export function planCoursePath(
  published: readonly CoursePathCourse[],
  currentSlug: string,
  pathSlugs: readonly string[] = HOME_LEARNING_PATH_SLUGS,
): { steps: CoursePathStep[]; next: CoursePathStep | null } | null {
  const plan = planHomeCourses(published, pathSlugs);
  if (plan.mode !== 'path') return null;
  const currentIndex = plan.steps.findIndex((course) => course.slug === currentSlug);
  if (currentIndex < 0) return null;

  const steps = plan.steps.map((course, index) => ({
    ...course,
    step: describePathStep(index, index > 0 ? plan.steps[index - 1].title : null),
    current: index === currentIndex,
  }));
  return { steps, next: steps[currentIndex + 1] ?? null };
}

/** The bundle a course page offers: of the bundles that hold this course, the one Home would offer. */
export function pickCourseBundle(bundles: readonly PublishedBundle[], courseSlug: string): PublishedBundle | null {
  return pickHomeBundle(bundles.filter((bundle) => bundle.decisionFacts.courses.some((course) => course.slug === courseSlug)));
}
