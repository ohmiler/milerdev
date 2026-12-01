import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import CourseSectionNav from '@/components/course/CourseSectionNav';

describe('CourseSectionNav', () => {
  it('links to each course section by its id, with a count where the section has one', () => {
    const html = renderToStaticMarkup(
      <CourseSectionNav
        items={[
          { id: 'course-overview', label: 'สิ่งที่ได้เรียน' },
          { id: 'course-curriculum', label: 'บทเรียน', count: 92 },
          { id: 'course-reviews', label: 'รีวิว', count: 0 },
        ]}
      />,
    );

    expect(html).toContain('aria-label="ส่วนต่าง ๆ ของคอร์ส"');
    expect(html).toContain('href="#course-overview"');
    expect(html).toContain('href="#course-curriculum"');
    expect(html).toContain('>92<');
    // A section with nothing to count shows no zero.
    expect(html).toContain('href="#course-reviews"');
    expect(html).not.toContain('>0<');
  });
});
