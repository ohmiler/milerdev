import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CourseCard from '@/components/course/CourseCard';
import {
  deriveCourseDecisionFacts,
  type CourseDecisionSource,
} from '@/lib/commerce/course-decision-facts';

const NOW = new Date('2026-09-01T05:00:00.000Z');

function decisionFacts(overrides: Partial<CourseDecisionSource> = {}) {
  return deriveCourseDecisionFacts({
    slug: 'react-nextjs-masterclass',
    regularPrice: 1990,
    lessonCount: 12,
    ...overrides,
  }, { now: NOW });
}

const baseProps = {
  id: 'course-1',
  title: 'React & Next.js Masterclass',
  slug: 'react-nextjs-masterclass',
  description: 'สร้างเว็บแอปพลิเคชันจากพื้นฐานไปจนถึงการใช้งานจริง',
  thumbnailUrl: null,
  decisionFacts: decisionFacts(),
} as const;

describe('shared Home and Catalog CourseCard decision evidence', () => {
  it('names its topics once above the title, and keeps the free preview off the cover', () => {
    const html = renderToStaticMarkup(
      <CourseCard
        {...baseProps}
        thumbnailUrl="https://milerdev.b-cdn.net/courses/cover.png"
        decisionFacts={decisionFacts({ freePreviewCount: 5 })}
        tags={[{ id: 'tag-1', name: 'React', slug: 'react' }, { id: 'tag-2', name: 'JavaScript', slug: 'javascript' }]}
      />,
    );

    expect(html.match(/React · JavaScript/g)).toHaveLength(1);
    expect(html.indexOf('React · JavaScript')).toBeLessThan(html.indexOf('<h3'));
    // A badge over the cover hid the title printed on real course covers.
    expect(html.indexOf('ทดลองเรียนฟรี 5 บท')).toBeGreaterThan(html.indexOf('<h3'));
  });

  it('shows a learning-path label instead of the topics when Home gives one', () => {
    const html = renderToStaticMarkup(
      <CourseCard {...baseProps} thumbnailUrl="https://milerdev.b-cdn.net/courses/cover.png" eyebrow="ขั้นที่ 1 · เริ่มที่นี่" tags={[{ id: 'tag-1', name: 'React', slug: 'react' }]} />,
    );

    expect(html).toContain('ขั้นที่ 1 · เริ่มที่นี่');
    expect(html).not.toContain('>React<');
  });

  it('renders truthful optional metadata and keeps one course link', () => {
    const html = renderToStaticMarkup(
      <CourseCard
        {...baseProps}
        decisionFacts={decisionFacts({
          instructor: { name: 'Miler' },
          knownDurationSeconds: 5460,
          freePreviewCount: 1,
          verifiedReview: { average: 4.8, count: 24 },
        })}
        tags={[{ id: 'tag-1', name: 'React', slug: 'react' }]}
      />,
    );

    expect(html).toContain('React');
    expect(html).toContain('1 ชม. 31 นาที');
    expect(html).toContain('ทดลองเรียนฟรี 1 บท');
    expect(html).toContain('สอนโดย Miler');
    expect(html).toContain('4.8 · 24 รีวิว');
    expect(html).toContain('ดูรายละเอียด');
    expect(html.match(/<a\b/g)).toHaveLength(1);
  });

  it('offers the first free lesson as its own link beside the link to the course', () => {
    const html = renderToStaticMarkup(
      <CourseCard
        {...baseProps}
        decisionFacts={decisionFacts({ freePreviewCount: 5 })}
        freeLessonHref="/courses/react-nextjs-masterclass/learn/lesson-1"
      />,
    );

    const links = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)].map(([, href, text]) => ({ href, text: text.replace(/<[^>]+>/g, '') }));
    expect(links).toEqual([
      { href: '/courses/react-nextjs-masterclass', text: 'React &amp; Next.js Masterclass' },
      { href: '/courses/react-nextjs-masterclass/learn/lesson-1', text: 'ดูบทเรียนฟรี 5 บท' },
    ]);
    expect(html).not.toContain('ทดลองเรียนฟรี 5 บท');
  });

  it('omits unavailable evidence without adding fallback claims', () => {
    const html = renderToStaticMarkup(<CourseCard {...baseProps} />);

    expect(html).not.toContain('ชม.');
    expect(html).not.toContain('ทดลองเรียนฟรี');
    expect(html).not.toContain('สอนโดย');
    expect(html).toContain('ดูรายละเอียด');
  });

  it('uses existing course data for missing media without implying a real thumbnail', () => {
    const html = renderToStaticMarkup(
      <CourseCard
        {...baseProps}
        tags={[{ id: 'tag-1', name: 'React', slug: 'react' }]}
      />,
    );

    expect(html).toContain('>React</span>');
    expect(html).toContain('React &amp; Next.js Masterclass');
    expect(html).not.toContain('COURSE /');
    expect(html).not.toContain('Learning module');
    expect(html).not.toContain('<img');
  });

  it('reserves responsive geometry for a real course thumbnail', () => {
    const html = renderToStaticMarkup(
      <CourseCard {...baseProps} thumbnailUrl="https://cdn.example.com/course.webp" />,
    );

    expect(html).toContain('width="640"');
    expect(html).toContain('height="360"');
  });

  it('serves an uploaded cover resized for the card instead of the original file', () => {
    // Production covers are 2,752px PNGs of about 7 MB; the card shows them at about 400px.
    const original = 'https://milerdev.b-cdn.net/courses/cover.png';
    const html = renderToStaticMarkup(<CourseCard {...baseProps} thumbnailUrl={original} />);

    expect(html).toContain(`src="/_next/image?url=${encodeURIComponent(original)}`);
    expect(html).toContain(`/_next/image?url=${encodeURIComponent(original)}&amp;w=640&amp;q=75 640w`);
    expect(html).toContain('sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"');
    expect(html).not.toContain(`src="${original}"`);
  });

  it('shows a cover from a host the optimizer may not fetch as uploaded', () => {
    const html = renderToStaticMarkup(
      <CourseCard {...baseProps} thumbnailUrl="https://cdn.example.com/course.webp" />,
    );

    expect(html).toContain('src="https://cdn.example.com/course.webp"');
    expect(html).not.toContain('/_next/image');
  });

  it('keeps the regular price in the card footer instead of covering the thumbnail', () => {
    const html = renderToStaticMarkup(<CourseCard {...baseProps} />);

    expect(html).toContain('data-slot="card-footer"');
    expect(html).toContain('aria-label="ราคา ฿1,990"');
    expect(html).toContain('฿1,990');
    expect(html).not.toContain('price-badge');
  });

  it('shows promotion evidence together in the footer', () => {
    const html = renderToStaticMarkup(
      <CourseCard
        {...baseProps}
        decisionFacts={decisionFacts({ promotion: { price: 1490 } })}
      />,
    );

    expect(html).toContain('ราคาพิเศษ ฿1,490 จาก ฿1,990 ลด 25%');
    expect(html).toContain('฿1,990');
    expect(html).toContain('ลด 25%');
  });

  it('uses a restrained free-price treatment', () => {
    const html = renderToStaticMarkup(
      <CourseCard {...baseProps} decisionFacts={decisionFacts({ regularPrice: 0 })} />,
    );

    expect(html).toContain('aria-label="ราคา ฟรี"');
    expect(html).toContain('>ฟรี</strong>');
  });

  it('keeps a preparing course discoverable without presenting an enrollment price', () => {
    const html = renderToStaticMarkup(
      <CourseCard {...baseProps} decisionFacts={decisionFacts({ lessonCount: 0 })} />,
    );

    expect(html).toContain('กำลังเตรียมเนื้อหา');
    expect(html).toContain('ยังไม่เปิดลงทะเบียน');
    expect(html).toContain('ดูรายละเอียด');
    expect(html).not.toContain('aria-label="ราคา');
  });

  it('says until when a promotion price lasts, and says nothing for a promotion without an end', () => {
    const ending = renderToStaticMarkup(
      <CourseCard {...baseProps} decisionFacts={decisionFacts({ promotion: { price: 995, startsAt: null, endsAt: new Date('2026-09-30T16:59:00.000Z') } })} />,
    );
    const openEnded = renderToStaticMarkup(
      <CourseCard {...baseProps} decisionFacts={decisionFacts({ promotion: { price: 995, startsAt: null, endsAt: null } })} />,
    );

    expect(ending).toContain('ราคานี้ถึง 30 ก.ย.');
    expect(openEnded).toContain('ลด 50%');
    expect(openEnded).not.toContain('ราคานี้ถึง');
  });
});
