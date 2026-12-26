import { renderToStaticMarkup } from 'react-dom/server';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import BundleCourseRow from '@/components/bundle/BundleCourseRow';
import { BundleOwnershipProvider } from '@/components/bundle/BundleOwnership';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';

// These rows are what everyone gets in the cached page; bundle-ownership.test.tsx covers what a member owns.
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }));

const NOW = new Date('2026-09-02T05:00:00.000Z');

function Row(props: ComponentProps<typeof BundleCourseRow>) {
  return (
    <BundleOwnershipProvider bundleId="bundle-1" courses={[props.course]} bundleFormatted="฿1,500">
      <BundleCourseRow {...props} />
    </BundleOwnershipProvider>
  );
}

function includedCourse(overrides: {
  lessonCount?: number;
  thumbnailUrl?: string | null;
} = {}) {
  const facts = deriveBundleDecisionFacts({
    slug: 'full-stack',
    price: '1500.00',
    courses: [{
      id: 'typescript',
      title: 'TypeScript สำหรับงานจริงที่มีชื่อคอร์สภาษาไทยยาวมาก',
      slug: 'typescript',
      orderIndex: 0,
      regularPrice: '1000.00',
      promotion: { price: '800.00' },
      lessonCount: overrides.lessonCount ?? 6,
      knownDurationSeconds: 5_460,
      freePreviewCount: 2,
      instructor: { name: 'Miler' },
      verifiedReview: { average: 4.8, count: 24 },
    }],
  }, { now: NOW });

  return {
    course: facts.courses[0]!,
    thumbnailUrl: overrides.thumbnailUrl ?? null,
  };
}

describe('BundleCourseRow', () => {
  it('gives a course without a cover the generated artwork instead of an empty box', () => {
    const { course } = includedCourse();
    const withoutCover = renderToStaticMarkup(<Row course={course} description={null} thumbnailUrl={null} position={1} />);
    const withCover = renderToStaticMarkup(<Row course={course} description={null} thumbnailUrl={'cdn.example.test/typescript.jpg'} position={1} />);

    // The generated artwork prints the course title on the cover; a real cover is an image instead.
    const artworkTitle = `>${course.title}</strong>`;
    expect(withoutCover).not.toContain('<img');
    expect(withoutCover).toContain(artworkTitle);
    expect(withCover).toContain('<img');
    expect(withCover).not.toContain(artworkTitle);
  });

  it('renders the included Course state and evidence from decision facts', () => {
    const { course } = includedCourse();
    const html = renderToStaticMarkup(
      <Row
        course={course}
        description={'เรียนจากพื้นฐานจนทำโปรเจกต์จริง'}
        thumbnailUrl={'cdn.example.test/typescript.jpg'}
        position={1}
      />,
    );

    expect(html).toContain('พร้อมเรียน');
    expect(html).not.toContain('มีสิทธิ์เรียนแล้ว');
    expect(html).toContain('6 บทเรียน');
    expect(html).toContain('1 ชม. 31 นาที');
    expect(html).toContain('ทดลองเรียน 2 บท');
    expect(html).toContain('สอนโดย Miler');
    expect(html).toContain('4.8 · 24 รีวิว');
    expect(html).toContain('ราคาปัจจุบัน');
    expect(html).toContain('฿800');
    expect(html).toContain('฿1,000');
    expect(html).toContain('/courses/typescript');
    expect(html).toContain('src="https://cdn.example.test/typescript.jpg"');
    expect(html).toContain('width="640"');
    expect(html).toContain('height="360"');
    expect(html.match(/<a\b/g)).toHaveLength(1);
  });

  it('describes the 12rem cover column so tablets do not download a full-width cover', () => {
    const { course } = includedCourse();
    const original = 'https://milerdev.b-cdn.net/courses/typescript.png';
    const html = renderToStaticMarkup(
      <Row course={course} description={null} thumbnailUrl={original} position={1} />,
    );

    expect(html).toContain(`src="/_next/image?url=${encodeURIComponent(original)}`);
    expect(html).toContain('sizes="(min-width: 640px) 12rem, 100vw"');
  });

  it('shows truthful preparing state without inventing optional evidence', () => {
    const facts = deriveBundleDecisionFacts({
      slug: 'preparing-path',
      price: '500.00',
      courses: [{
        id: 'preparing',
        title: 'คอร์สที่กำลังเตรียมบทเรียน',
        slug: 'preparing',
        orderIndex: 0,
        regularPrice: '500.00',
        lessonCount: 0,
      }],
    }, { now: NOW });

    const html = renderToStaticMarkup(
      <Row
        course={facts.courses[0]!}
        description={null}
        thumbnailUrl={null}
        position={1}
      />,
    );

    expect(html).toContain('กำลังเตรียมเนื้อหา');
    expect(html).not.toContain('พร้อมเรียน');
    expect(html).not.toContain('ทดลองเรียน');
    expect(html).not.toContain('สอนโดย');
    expect(html).not.toContain('รีวิว');
    expect(html.match(/<a\b/g)).toHaveLength(1);
  });
});
