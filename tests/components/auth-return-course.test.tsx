import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import AuthReturnCourse from '@/components/auth/AuthReturnCourse';

const course = {
  title: 'JavaScript Mastery',
  slug: 'javascript-mastery',
  thumbnailUrl: null,
  priceLabel: '฿2,500',
};

describe('AuthReturnCourse', () => {
  it('names the chosen course and its price above the form', () => {
    const html = renderToStaticMarkup(<AuthReturnCourse course={course} />);

    expect(html).toContain('aria-label="คอร์สที่คุณเลือก"');
    expect(html).toContain('JavaScript Mastery');
    expect(html).toContain('฿2,500');
  });

  it('shows no price for a course that is not open for enrollment', () => {
    const html = renderToStaticMarkup(<AuthReturnCourse course={{ ...course, priceLabel: null }} />);

    expect(html).toContain('JavaScript Mastery');
    expect(html).not.toContain('฿');
  });

  it('carries the next step it is given, such as the link for a new buyer', () => {
    const html = renderToStaticMarkup(
      <AuthReturnCourse course={course}>
        ยังไม่มีบัญชี? <a href="/register?callbackUrl=%2Fcourses%2Fjavascript-mastery">สมัครสมาชิกฟรี</a>
      </AuthReturnCourse>,
    );

    expect(html).toContain('href="/register?callbackUrl=%2Fcourses%2Fjavascript-mastery"');
    expect(html).toContain('สมัครสมาชิกฟรี');
  });
});
