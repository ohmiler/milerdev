import { describe, expect, it } from 'vitest';

import { courseSlugFromReturnPath } from '@/lib/courses/auth-return-path';

describe('courseSlugFromReturnPath', () => {
  it('reads the slug of a course page', () => {
    expect(courseSlugFromReturnPath('/courses/javascript-mastery')).toBe('javascript-mastery');
    expect(courseSlugFromReturnPath('/courses/javascript-mastery/')).toBe('javascript-mastery');
  });

  it('ignores every path that is not a single course page', () => {
    for (const path of ['/courses', '/courses/', '/courses/a/learn', '/courses/a/learn/lesson-1', '/bundles/a', '/dashboard', '/']) {
      expect(courseSlugFromReturnPath(path), path).toBeNull();
    }
  });

  it('gives null for a slug that cannot be decoded', () => {
    expect(courseSlugFromReturnPath('/courses/%E0%A4%A')).toBeNull();
  });
});
