import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { HOME_LEARNING_PATH_SLUGS } from '@/lib/home/course-plan';
import {
  HOME_COURSE_SHOWCASE,
  HOME_LEARNING_PAGE_SCREEN,
  HOME_LESSON_SCREEN,
  pickFeaturedLesson,
} from '@/lib/home/course-showcase';

describe('Home course showcase', () => {
  it('has a cover and a result for every course on the path, and every picture it names exists', () => {
    for (const slug of HOME_LEARNING_PATH_SLUGS) expect(HOME_COURSE_SHOWCASE[slug], slug).toBeTruthy();

    const pictures = [...Object.values(HOME_COURSE_SHOWCASE).map((course) => course!.cover), HOME_LESSON_SCREEN.src, HOME_LEARNING_PAGE_SCREEN.src];
    for (const picture of pictures) expect(existsSync(resolve(process.cwd(), `public${picture}`)), picture).toBe(true);
  });

  it('features the pictured lesson while it is free, else the first one', () => {
    const lessons = [{ id: 'first' }, { id: HOME_LESSON_SCREEN.lessonId }];
    expect(pickFeaturedLesson(lessons)).toBe(lessons[1]);
    expect(pickFeaturedLesson(lessons.slice(0, 1))).toBe(lessons[0]);
  });
});
