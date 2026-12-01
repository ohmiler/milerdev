import { describe, expect, it } from 'vitest';

import { formatCourseDuration, formatLessonClock } from '@/lib/courses/duration';

describe('formatCourseDuration', () => {
  it.each([
    [5_460, '1 ชม. 31 นาที'],
    [3_600, '1 ชม.'],
    [1_800, '30 นาที'],
    [59, null],
    [null, null],
  ] as const)('formats %s seconds as concise Thai evidence', (seconds, expected) => {
    expect(formatCourseDuration(seconds)).toBe(expected);
  });
});

describe('formatLessonClock', () => {
  it.each([
    [69, '1:09'],
    [870, '14:30'],
    [3_723, '1:02:03'],
    [5, '0:05'],
    [0, null],
    [null, null],
  ] as const)('shows %s seconds as a clock', (seconds, expected) => {
    expect(formatLessonClock(seconds)).toBe(expected);
  });
});
