import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FAQ_CATEGORIES } from '@/app/faq/faq-data';
import ContactForm from '@/components/contact/ContactForm';
import FAQAccordion, { FAQAnswer } from '@/components/faq/FAQAccordion';

const quote = String.fromCharCode(34);

// The form fills in a signed-in member's details; these static renders are a visitor's.
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }));

describe('studio and support page contracts', () => {
  it('preserves the four FAQ categories and all fourteen published answers', () => {
    expect(FAQ_CATEGORIES).toHaveLength(4);
    expect(FAQ_CATEGORIES.flatMap((category) => category.items)).toHaveLength(14);
    expect(FAQ_CATEGORIES[3].items[0].a).toContain(`${quote}ลืมรหัสผ่าน${quote}`);
    expect(FAQ_CATEGORIES[3].items[2].a).toContain('milerdev.official@gmail.com');
  });

  it('keeps support answers structured around canonical destinations', () => {
    const allItems = FAQ_CATEGORIES.flatMap((category) => category.items);
    const beginner = allItems.find((item) => item.q === 'ต้องมีพื้นฐานการเขียนโปรแกรมก่อนไหม?');
    const refund = allItems.find((item) => item.q === 'ขอคืนเงินได้ไหม?');
    const forgotPassword = allItems.find((item) => item.q === 'ลืมรหัสผ่านทำอย่างไร?');
    const changeEmail = allItems.find((item) => item.q === 'เปลี่ยนอีเมลหรือรหัสผ่านได้ไหม?');

    expect(beginner?.link?.href).toBe('/courses');
    expect(refund?.link?.href).toBe('/terms#terms-payment');
    expect(forgotPassword?.link?.href).toBe('/forgot-password');
    expect(changeEmail?.link?.href).toBe('/contact');
    expect(refund?.a).not.toContain('ไม่มีนโยบายคืนเงิน');
    // Says the same as the terms: a paid digital course is not refunded.
    expect(refund?.a).toContain('ขอคืนเงินไม่ได้');

    const html = renderToStaticMarkup(<FAQAnswer item={refund!} />);
    expect(html).toContain(`href=${quote}/terms#terms-payment${quote}`);
    expect(html).toContain('อ่านเงื่อนไขการชำระเงิน');
  });

  it('renders closed FAQ disclosures with explicit controls and hidden regions', () => {
    const html = renderToStaticMarkup(
      <FAQAccordion categoryIndex={0} items={FAQ_CATEGORIES[0].items.slice(0, 2)} />,
    );

    expect(html.match(new RegExp(`<button[^>]*type=${quote}button${quote}`, 'g'))).toHaveLength(2);
    expect(html.match(new RegExp(`aria-expanded=${quote}false${quote}`, 'g'))).toHaveLength(2);
    expect(html.match(/data-slot="accordion-item"/g)).toHaveLength(2);
    expect(html.match(/data-slot="accordion-trigger"/g)).toHaveLength(2);
    expect(html).not.toContain(FAQ_CATEGORIES[0].items[0].a);
  });

  it('retains Contact field names, limits, and an explicit submit task', () => {
    const html = renderToStaticMarkup(<ContactForm />);

    expect(html).toContain(`name=${quote}website${quote}`);
    expect(html).toContain(`name=${quote}name${quote}`);
    expect(html).toContain(`minLength=${quote}2${quote}`);
    expect(html).toContain(`name=${quote}email${quote}`);
    // The subject is one of four topics, each a label the API accepts (2 to 200 characters).
    expect(html.match(new RegExp(`<input type=${quote}radio${quote} required=${quote}${quote}[^>]*name=${quote}subject${quote}`, 'g'))).toHaveLength(4);
    expect(html).toContain(`name=${quote}message${quote}`);
    expect(html).toContain(`minLength=${quote}10${quote}`);
    expect(html).toContain(`maxLength=${quote}5000${quote}`);
    expect(html).toMatch(new RegExp(`<button[^>]*type=${quote}submit${quote}`));
  });

  it('keeps the Contact API request and anti-spam payload boundary', () => {
    const source = readFileSync('src/components/contact/ContactForm.tsx', 'utf8');

    expect(source).toContain(`fetch('/api/contact'`);
    expect(source).toContain(`method: 'POST'`);
    expect(source).toContain(`'Content-Type': 'application/json'`);
    expect(source).toContain('_honey: honey');
    expect(source).toContain('_timestamp: formLoadTime.current');
  });
});
