import { describe, expect, it } from 'vitest';

import {
  calculateCourseProgress,
  derivePersistedLearningProgress,
} from '@/lib/learning/progress';

describe('learning progress persistence boundary', () => {
  it('keeps watch position monotonic when a stale client reports a lower value', () => {
    expect(derivePersistedLearningProgress(
      { completed: false, watchTimeSeconds: 120 },
      { watchTimeSeconds: 60 },
    )).toEqual({
      completed: false,
      watchTimeSeconds: 120,
      changed: false,
    });
  });

  it('makes repeated completion updates idempotent', () => {
    expect(derivePersistedLearningProgress(
      { completed: true, watchTimeSeconds: 120 },
      { completed: true, watchTimeSeconds: 120 },
    )).toEqual({
      completed: true,
      watchTimeSeconds: 120,
      changed: false,
    });
  });

  it('preserves the existing explicit completion policy', () => {
    expect(derivePersistedLearningProgress(
      { completed: true, watchTimeSeconds: 120 },
      { completed: false },
    )).toEqual({
      completed: false,
      watchTimeSeconds: 120,
      changed: true,
    });
  });

  it('caps incomplete progress at 99% and never marks 200/201 completed', () => {
    expect(calculateCourseProgress(0, 0)).toEqual({ progressPercent: 0, courseCompleted: false });
    expect(calculateCourseProgress(0, 201)).toEqual({ progressPercent: 0, courseCompleted: false });
    expect(calculateCourseProgress(100, 201)).toEqual({ progressPercent: 50, courseCompleted: false });
    expect(calculateCourseProgress(200, 201)).toEqual({ progressPercent: 99, courseCompleted: false });
    expect(calculateCourseProgress(201, 201)).toEqual({ progressPercent: 100, courseCompleted: true });
    expect(calculateCourseProgress(202, 201)).toEqual({ progressPercent: 100, courseCompleted: true });
  });
});
