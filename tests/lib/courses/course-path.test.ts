import { describe, expect, it } from 'vitest';

import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { pickCourseBundle, planCoursePath, type CoursePathCourse } from '@/lib/courses/course-path';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const PATH = ['html', 'js', 'react'];

const course = (slug: string): CoursePathCourse => ({ slug, title: `Course ${slug}`, thumbnailUrl: null, lessonCount: 10, durationSeconds: 3600 });

function bundle(id: string, price: number, slugs: string[]): PublishedBundle {
  return {
    id,
    slug: id,
    title: `Bundle ${id}`,
    description: null,
    decisionFacts: deriveBundleDecisionFacts({
      slug: id,
      price,
      courses: slugs.map((slug, index) => ({ id: `${id}-${slug}`, title: slug, slug, orderIndex: index, regularPrice: 1000, lessonCount: 10 })),
    }, { now: NOW }),
  };
}

describe('course page learning path', () => {
  it('marks this course on the path and names the step after it', () => {
    const plan = planCoursePath([course('react'), course('figma'), course('html'), course('js')], 'html', PATH);

    expect(plan?.steps.map(({ slug, step, current }) => ({ slug, step, current }))).toEqual([
      { slug: 'html', step: 'ขั้นที่ 1 · เริ่มที่นี่', current: true },
      { slug: 'js', step: 'ขั้นที่ 2 · ต่อจาก Course html', current: false },
      { slug: 'react', step: 'ขั้นที่ 3 · ต่อจาก Course js', current: false },
    ]);
    expect(plan?.next?.slug).toBe('js');
  });

  it('has no next step on the last course, and no path for a course off it or a path not published', () => {
    expect(planCoursePath([course('html'), course('js'), course('react')], 'react', PATH)?.next).toBeNull();
    expect(planCoursePath([course('html'), course('js'), course('figma')], 'figma', PATH)).toBeNull();
    expect(planCoursePath([course('html'), course('figma')], 'html', PATH)).toBeNull();
  });
});

describe('course page bundle', () => {
  it('offers a bundle on sale that holds this course, the one with the most courses', () => {
    const pair = bundle('pair', 1500, ['html', 'js']);
    const all = bundle('all', 2990, ['html', 'js', 'react', 'figma']);
    const other = bundle('other', 1000, ['react', 'figma']);

    expect(pickCourseBundle([pair, all, other], 'html')?.id).toBe('all');
    expect(pickCourseBundle([pair, other], 'react')?.id).toBe('other');
  });

  it('offers none when no bundle holds the course or none saves money', () => {
    expect(pickCourseBundle([bundle('other', 1000, ['react', 'figma'])], 'html')).toBeNull();
    expect(pickCourseBundle([bundle('dear', 5000, ['html', 'js'])], 'html')).toBeNull();
  });
});
