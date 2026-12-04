import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/layout/Navbar', () => ({ default: () => <div data-layout="navbar" /> }));
vi.mock('@/components/layout/Footer', () => ({ default: () => <div data-layout="footer" /> }));
vi.mock('@/lib/courses/site-promotion', () => ({ getSitePromotion: async () => null }));
vi.mock('@/lib/navbar-session', () => ({ readNavbarSession: async () => undefined }));

import HostingerPage, { metadata } from '@/app/hostinger/page';
import {
  HOSTINGER_AFFILIATE_URL,
  HOSTINGER_COUPON,
  HOSTINGER_DISCLOSURE,
  HOSTINGER_PRODUCTS,
} from '@/lib/content/hostinger';

const html = renderToStaticMarkup(await HostingerPage());
const visibleText = html.replace(/<[^>]+>/g, ' ');

describe('Hostinger sponsor page', () => {
  it('sends every link to Hostinger through the affiliate link, in a new tab, marked as sponsored', () => {
    const hostingerLinks = [...html.matchAll(/<a\b[^>]*hostinger\.com[^>]*>/g)].map((match) => match[0]);

    expect(hostingerLinks.length).toBeGreaterThanOrEqual(4);
    for (const link of hostingerLinks) {
      expect(link).toContain(`href="${HOSTINGER_AFFILIATE_URL}"`);
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="sponsored noopener"');
    }
  });

  it('says it is sponsored and that the owner earns a commission before the products', () => {
    expect(HOSTINGER_DISCLOSURE).toContain('สปอนเซอร์');
    expect(HOSTINGER_DISCLOSURE).toContain('ค่าคอมมิชชัน');
    const disclosure = html.indexOf(HOSTINGER_DISCLOSURE);
    expect(disclosure).toBeGreaterThan(-1);
    expect(disclosure).toBeLessThan(html.indexOf('id="products"'));
  });

  it('shows the coupon with the plan lengths it works with', () => {
    expect(visibleText).toContain(HOSTINGER_COUPON.code);
    expect(visibleText).toContain('12 หรือ 24 เดือน');
    expect(visibleText).toContain('1 เดือนไม่ได้');
  });

  it('describes every product without quoting a price or a discount size', () => {
    for (const product of HOSTINGER_PRODUCTS) expect(visibleText).toContain(product.name);
    // Hostinger's prices and promotions change; the owner has not given any, so the page states none.
    expect(visibleText).not.toMatch(/฿|บาท|\d\s*%/);
  });

  it('has its own title, description and canonical address', () => {
    expect(metadata.title).toContain(HOSTINGER_COUPON.code);
    expect(metadata.alternates?.canonical).toBe('/hostinger');
    expect(String(metadata.description)).toContain('Hostinger');
  });
});
