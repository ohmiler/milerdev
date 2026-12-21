// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

import CheckoutDialog from '@/components/checkout/CheckoutDialog';
import CourseSectionNav from '@/components/course/CourseSectionNav';
import EnrollButton from '@/components/course/EnrollButton';
import FAQSearch from '@/components/faq/FAQSearch';
import PaymentRecordDetails from '@/components/proof/PaymentRecordDetails';
import { prepareLessonContent } from '@/lib/learning/lesson-content';
import type { PaymentRecord } from '@/lib/commerce/payment-records';

describe('PR 5 performance boundaries, mobile touch ergonomics, and checkout/receipt layout', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps zod out of client teaching-guide helpers and wraps lesson code blocks server-side', () => {
    const clientGuideSource = readFileSync(resolve(process.cwd(), 'src/lib/courses/teaching-guide.ts'), 'utf8');
    expect(clientGuideSource).not.toContain("from 'zod'");

    const html = prepareLessonContent('<pre><code class="language-ts">const x = 1;</code></pre>') ?? '';
    expect(html).toContain('<div class="lesson-code-block">');
    expect(html).toContain('<div class="lesson-code-toolbar">');
    expect(html).toContain('data-copy-code=""');
    expect(html).toContain('<pre data-language="ts"><code>');
  });

  it('does not mount CheckoutDialog until the buyer opens checkout', () => {
    const { container } = render(<EnrollButton courseId="c1" courseSlug="course-1" price={1490} />);
    expect(screen.getByRole('button', { name: /ซื้อคอร์สนี้/ })).toBeTruthy();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('wraps FAQSearch mobile category chips and renders conditional scroll fades on CourseSectionNav', () => {
    const { container } = render(
      <>
        <FAQSearch
          categories={[
            { title: 'หมวด 1', items: [{ q: 'คำถาม', a: 'คำตอบ' }] },
            { title: 'หมวด 2', items: [{ q: 'คำถาม 2', a: 'คำตอบ 2' }] },
          ]}
          nav={<nav aria-label="เดสก์ท็อป" />}
          footer={<div />}
        >
          <div />
        </FAQSearch>
        <CourseSectionNav items={[{ id: 'overview', label: 'ภาพรวม' }, { id: 'lessons', label: 'บทเรียน', count: 5 }]} />
      </>,
    );

    const faqMobileNav = screen.getByRole('navigation', { name: 'ข้ามไปยังหมวดคำถาม' });
    expect(faqMobileNav.className).toContain('flex-wrap');
    expect(container.querySelector('[data-section-nav-fade="right"]')).toBeTruthy();
  });

  it('separates CheckoutDialog order summary from elevated payment method buttons and balances PaymentRecordDetails 2x2 grid', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({
        review: {
          target: { type: 'course', id: 'c1', title: 'Next.js Pro', href: '/courses/nextjs' },
          price: { amountDue: '1490.00', currency: 'THB' },
          comparison: null,
          access: { ownedCount: 0, totalCount: 1, description: 'เปิดสิทธิ์ทันที' },
          action: 'pay',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })),
    );

    render(
      <CheckoutDialog
        open
        onClose={vi.fn()}
        target={{ type: 'course', id: 'c1' }}
        returnFocusRef={{ current: null }}
        onEnrolled={vi.fn()}
      />,
    );

    expect(await screen.findByText('เลือกวิธีชำระเงิน')).toBeTruthy();
    const summaryCard = screen.getByText('Next.js Pro').closest('[data-slot="card"]');
    expect(summaryCard?.className).toContain('bg-muted');

    cleanup();

    const record: PaymentRecord = {
      id: 'pay-2x2',
      presentation: {
        target: { type: 'course', title: 'Next.js Pro', href: '/courses/nextjs' },
        attempt: { id: 'pay-2x2', method: 'promptpay', createdAt: '2026-09-01T10:00:00.000Z' },
        quote: { amountFormatted: '฿1,490.00' },
        payment: { state: 'completed-ready', label: 'ชำระแล้ว', heading: 'ชำระแล้ว', description: 'เรียบร้อย' },
        access: { state: 'ready', enrolledCount: 1, totalCount: 1 },
        recovery: { kind: 'learn', label: 'เข้าเรียน', href: '/courses/nextjs/learn' },
      },
    } as unknown as PaymentRecord;

    const { container } = render(<PaymentRecordDetails record={record} />);
    const refCell = screen.getByText('เลขอ้างอิง').closest('div');
    expect(refCell?.className).not.toContain('sm:col-span-2');
    expect(container.querySelectorAll('dl > div')).toHaveLength(4);
  });
});
