import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import CourseDetailClient, { CourseDetailProvider } from '@/components/course/CourseDetailClient';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

describe('course detail enrollment presentation', () => {
  it('does not render a purchase action for a course with no lessons', () => {
    const decisionFacts = deriveCourseDecisionFacts({
      slug: 'course-one',
      regularPrice: 1290,
      promotion: { price: 990 },
      lessonCount: 0,
    }, { now: new Date('2026-09-01T05:00:00.000Z') });
    const html = renderToStaticMarkup(
      <CourseDetailProvider>
        <CourseDetailClient
          courseId="course-1"
          courseSlug="course-one"
          decisionFacts={decisionFacts}
          renderMode="button"
        />
      </CourseDetailProvider>,
    );

    expect(html).toContain('คอร์สกำลังเตรียมเนื้อหา');
    expect(html).toContain('ยังไม่เปิดให้ลงทะเบียนเรียน');
    expect(html).not.toContain('฿990');
  });

  it('keeps the learning recovery action for an already enrolled learner', () => {
    const decisionFacts = deriveCourseDecisionFacts({
      slug: 'course-one',
      regularPrice: 1290,
      lessonCount: 0,
    }, { now: new Date('2026-09-01T05:00:00.000Z') });
    const html = renderToStaticMarkup(
      <CourseDetailProvider initialStatus="enrolled">
        <CourseDetailClient
          courseId="course-1"
          courseSlug="course-one"
          decisionFacts={decisionFacts}
          renderMode="button"
        />
      </CourseDetailProvider>,
    );

    expect(html).toContain('เข้าเรียน / เรียนต่อ');
    expect(html).toContain('href="/courses/course-one/learn"');
    expect(html).not.toContain('ยังไม่เปิดให้ลงทะเบียนเรียน');
  });

  it('shows a visitor the sale price against the regular one, the discount, and what the course includes', () => {
    const decisionFacts = deriveCourseDecisionFacts({
      slug: 'html-css',
      regularPrice: 2500,
      promotion: { price: 1250, startsAt: null, endsAt: new Date('2026-12-31T16:59:59.000Z') },
      lessonCount: 92,
      knownDurationSeconds: 29_950,
      freePreviewCount: 5,
    }, { now: new Date('2026-12-01T05:00:00Z') });
    const html = renderToStaticMarkup(
      <CourseDetailProvider initialStatus="not-enrolled">
        <CourseDetailClient courseId="html-id" courseSlug="html-css" decisionFacts={decisionFacts} previewLessonHref="/courses/html-css/learn/l1" renderMode="button" />
      </CourseDetailProvider>,
    );

    expect(html).toContain('ราคาช่วงโปรโมชัน');
    expect(html).toContain('฿1,250');
    expect(html).toMatch(/<del[^>]*>฿2,500<\/del>/);
    expect(html).toContain('ลด 50%');
    expect(html).toContain('โปรจบ 31 ธ.ค.');
    // The free lesson is offered beside the buy button, even when the course also has a preview video.
    expect(html).toContain('href="/courses/html-css/learn/l1"');
    expect(html).toContain('ดูบทเรียนแรกฟรี');
    expect(html).toContain('วิดีโอ 92 บท รวม 8 ชม. 19 นาที');
    expect(html).toContain('ชำระครั้งเดียว เรียนได้ตลอดชีพ');
  });

  it('calls a free course free and does not mention paying', () => {
    const decisionFacts = deriveCourseDecisionFacts({ slug: 'intro', regularPrice: 0, lessonCount: 3 }, { now: new Date('2026-12-01T05:00:00Z') });
    const html = renderToStaticMarkup(
      <CourseDetailProvider initialStatus="not-enrolled">
        <CourseDetailClient courseId="intro-id" courseSlug="intro" decisionFacts={decisionFacts} renderMode="button" />
      </CourseDetailProvider>,
    );

    expect(html).toContain('ราคาคอร์ส');
    expect(html).toContain('ฟรี');
    expect(html).toContain('เริ่มเรียนได้ทันทีหลังลงทะเบียน');
    expect(html).not.toContain('ชำระครั้งเดียว');
    expect(html).not.toContain('ดูบทเรียนแรกฟรี');
  });
});
