import { describe, expect, it } from 'vitest';

import { prepareLessonContent } from '@/lib/learning/lesson-content';

describe('prepareLessonContent', () => {
  it('returns null for null, empty, or tag-only rich text', () => {
    expect(prepareLessonContent(null)).toBeNull();
    expect(prepareLessonContent(undefined)).toBeNull();
    expect(prepareLessonContent('')).toBeNull();
    expect(prepareLessonContent('   ')).toBeNull();
    expect(prepareLessonContent('<p></p>')).toBeNull();
    expect(prepareLessonContent('<p><br></p>')).toBeNull();
    expect(prepareLessonContent('<p>&nbsp;  </p>')).toBeNull();
    expect(prepareLessonContent('<div><p>\u00a0</p></div>')).toBeNull();
    expect(prepareLessonContent('<script>alert(1)</script>')).toBeNull();
  });

  it('keeps visible text and strips unsafe markup', () => {
    const html = prepareLessonContent('<p>สรุปเนื้อหา</p><script>alert(1)</script>');
    expect(html).toContain('สรุปเนื้อหา');
    expect(html).not.toContain('script');
  });

  it('keeps media-only lesson notes such as images or horizontal rules', () => {
    expect(prepareLessonContent('<p><img src="https://milerdev.b-cdn.net/diagram.png" alt="Diagram" /></p>')).toContain('<img');
    expect(prepareLessonContent('<hr />')).toContain('<hr');
  });
});
