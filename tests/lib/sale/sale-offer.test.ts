import { describe, expect, it } from 'vitest';

import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import {
  buildShareLinks,
  describeBundleLine,
  describeSaleBundle,
  describeSaleName,
  describeSaleSeo,
  formatSaleEnd,
  splitDiscountLabel,
  splitTimeLeft,
} from '@/lib/sale/sale-offer';

const NOW = new Date('2026-12-01T03:00:00.000Z');
const END = '2026-12-31T16:59:00.000Z';

// The December 2026 offer: four courses at half price and the four-course bundle at ฿2,990.
const pack = {
  title: 'Ultimate Frontend Mastery Pack',
  decisionFacts: deriveBundleDecisionFacts({
    slug: 'ultimate-frontend-mastery-pack',
    price: 2990,
    courses: [
      { id: 'html', title: 'HTML CSS Masterful', slug: 'html', orderIndex: 0, regularPrice: 2500, promotion: { price: 1250, startsAt: null, endsAt: new Date(END) }, lessonCount: 92 },
      { id: 'js', title: 'JavaScript Mastery', slug: 'js', orderIndex: 1, regularPrice: 2500, promotion: { price: 1250, startsAt: null, endsAt: new Date(END) }, lessonCount: 55 },
      { id: 'figma', title: 'Figma to Code', slug: 'figma', orderIndex: 2, regularPrice: 1590, promotion: { price: 795, startsAt: null, endsAt: new Date(END) }, lessonCount: 19 },
      { id: 'react', title: 'ReactJS Front-End Mastery', slug: 'react', orderIndex: 3, regularPrice: 1590, promotion: { price: 795, startsAt: null, endsAt: new Date(END) }, lessonCount: 42 },
    ],
  }, { now: NOW }),
};

describe('sale offer', () => {
  it('names the sale after the month it ends in, in Thai time', () => {
    expect(describeSaleName(END)).toBe('โปรธันวาคม');
    // 31 Dec 17:30 UTC is already 1 January in Bangkok.
    expect(describeSaleName('2026-12-31T17:30:00.000Z')).toBe('โปรมกราคม');
    expect(describeSaleName(null)).toBe('โปรโมชัน');
    expect(formatSaleEnd(END)).toBe('31 ธันวาคม 2569 เวลา 23:59 น.');
  });

  it('picks the discount out of the label so the page can colour it', () => {
    expect(splitDiscountLabel('ลด 50% ทุกคอร์ส')).toEqual({ lead: '', highlight: 'ลด 50%', rest: ' ทุกคอร์ส' });
    expect(splitDiscountLabel('คอร์สลดราคา สูงสุด 30%')).toEqual({ lead: 'คอร์สลดราคา สูงสุด ', highlight: '30%', rest: '' });
    expect(splitDiscountLabel('โปรพิเศษ')).toEqual({ lead: '', highlight: '', rest: 'โปรพิเศษ' });
  });

  it('prices the bundle against buying separately today and at regular prices', () => {
    const offer = describeSaleBundle(pack, 4);

    expect(offer).toMatchObject({
      courseCount: 4,
      lessonCount: 208,
      coversEveryCourse: true,
      priceFormatted: '฿2,990',
      separateCurrentFormatted: '฿4,090',
      separateRegularFormatted: '฿8,180',
      savingsTodayFormatted: '฿1,100',
      savingsRegularFormatted: '฿5,190',
      href: '/bundles/ultimate-frontend-mastery-pack',
    });
    expect(describeBundleLine(offer)).toBe('หรือเรียนครบ 4 คอร์ส ฿2,990');
    // A bundle that leaves out a published course does not claim to be the whole catalog.
    expect(describeBundleLine(describeSaleBundle(pack, 5))).toBe('หรือเรียนรวม 4 คอร์ส ฿2,990');
  });

  it('writes the search and share text from the same facts', () => {
    const seo = describeSaleSeo({
      promotion: { label: 'ลด 50% ทุกคอร์ส', maxDiscountPercent: 50, endsAt: END },
      bundle: describeSaleBundle(pack, 4),
      courseTitles: ['HTML CSS Masterful', 'JavaScript Mastery', 'ReactJS Front-End Mastery', 'Figma to Code'],
    });

    expect(seo.title).toBe('โปรธันวาคม ลด 50% ทุกคอร์ส + แพ็ก 4 คอร์ส ฿2,990');
    expect(seo.description).toBe('คอร์สเขียนเว็บภาษาไทย HTML CSS Masterful, JavaScript Mastery, ReactJS Front-End Mastery และ Figma to Code ลด 50% ทุกคอร์ส หรือเรียนครบ 4 คอร์ส 208 บทเรียน ในราคา ฿2,990 ถึง 31 ธ.ค. 2569');
  });

  it('builds each network\'s share link with the page address encoded', () => {
    const links = buildShareLinks('https://milerdev.com/sale', 'ลด 50% & แพ็ก');

    expect(links.facebook).toBe('https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fmilerdev.com%2Fsale');
    expect(links.line).toBe('https://social-plugins.line.me/lineit/share?url=https%3A%2F%2Fmilerdev.com%2Fsale');
    expect(links.x).toContain('url=https%3A%2F%2Fmilerdev.com%2Fsale');
    expect(links.x).toContain(`text=${encodeURIComponent('ลด 50% & แพ็ก')}`);
  });

  it('splits the time left into days, hours, minutes and seconds until it runs out', () => {
    expect(splitTimeLeft(Date.parse(END) - NOW.getTime())).toEqual({ days: 30, hours: 13, minutes: 59, seconds: 0 });
    expect(splitTimeLeft(61_500)).toEqual({ days: 0, hours: 0, minutes: 1, seconds: 1 });
    expect(splitTimeLeft(0)).toBeNull();
    expect(splitTimeLeft(-5)).toBeNull();
  });
});
