import { describe, expect, it } from 'vitest';

import { prepareLessonContent } from '@/lib/learning/lesson-content';
import { sanitizeRichContent } from '@/lib/security/sanitize';

describe('rich HTML sanitizer hardening (Tier C)', () => {
  it('demotes h1 tags to h2 in both course descriptions and lesson bodies so pages keep a single h1', () => {
    const courseHtml = sanitizeRichContent('<h1>หัวข้อใหญ่</h1><h2>หัวข้อย่อย</h2><p>เนื้อหา</p>');
    expect(courseHtml).not.toContain('<h1');
    expect(courseHtml).toContain('<h2>หัวข้อใหญ่</h2>');
    expect(courseHtml).toContain('<h2>หัวข้อย่อย</h2>');

    const lessonHtml = prepareLessonContent('<h1>หัวข้อในบทเรียน</h1><p>รายละเอียด</p>') ?? '';
    expect(lessonHtml).not.toContain('<h1');
    expect(lessonHtml).toContain('<h2>หัวข้อในบทเรียน</h2>');
  });

  it('permits https and relative image URLs while blocking cleartext http images', () => {
    const courseHtml = sanitizeRichContent(
      '<p><img src="https://milerdev.b-cdn.net/ok.png" alt="ok" />'
      + '<img src="/showcase/01-showcase-1024x768.webp" alt="local" />'
      + '<img src="http://insecure.example/leak.png" alt="insecure" /></p>',
    );
    expect(courseHtml).toContain('https://milerdev.b-cdn.net/ok.png');
    expect(courseHtml).toContain('/showcase/01-showcase-1024x768.webp');
    expect(courseHtml).not.toContain('http://insecure.example/leak.png');

    const lessonHtml = prepareLessonContent(
      '<p>text</p>'
      + '<img src="https://milerdev.b-cdn.net/ok.png" alt="ok" />'
      + '<img src="http://insecure.example/leak.png" alt="insecure" />',
    ) ?? '';
    expect(lessonHtml).toContain('https://milerdev.b-cdn.net/ok.png');
    expect(lessonHtml).not.toContain('http://insecure.example/leak.png');
    expect(lessonHtml).not.toContain('alt="insecure"');
  });
});
