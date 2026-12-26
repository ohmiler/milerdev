// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import HomeSponsor from '@/components/home/HomeSponsor';
import { HOSTINGER_AFFILIATE_URL, HOSTINGER_COUPON } from '@/lib/content/hostinger';

afterEach(cleanup);

describe('Home sponsor section', () => {
  it('says it is sponsored, shows the coupon and leads to the sponsor page', () => {
    render(<HomeSponsor flushTop />);
    const section = screen.getByRole('region', { name: /เรียนจบแล้ว/ });

    expect(within(section).getByText('สปอนเซอร์ · Hostinger')).toBeTruthy();
    expect(within(section).getByText(/ค่าคอมมิชชัน/)).toBeTruthy();
    expect(within(section).getByText(HOSTINGER_COUPON.code)).toBeTruthy();
    expect(within(section).getByText(new RegExp(HOSTINGER_COUPON.shortTerms))).toBeTruthy();
    expect(within(section).getByRole('button', { name: 'คัดลอกโค้ด' })).toBeTruthy();
    expect(within(section).getByRole('link', { name: 'ดูบริการที่แนะนำ' }).getAttribute('href')).toBe('/hostinger');
    // The sponsor page carries the full disclosure, so Home does not link to Hostinger directly.
    expect(section.querySelector(`a[href="${HOSTINGER_AFFILIATE_URL}"]`)).toBeNull();
    expect(within(section).getByRole('img').getAttribute('alt')).toContain('Hostinger');
  });
});
