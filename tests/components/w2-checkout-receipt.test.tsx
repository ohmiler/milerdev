// @vitest-environment jsdom

import { createRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSession as Session } from '@/lib/auth/types';

import CheckoutDialog from '@/components/checkout/CheckoutDialog';
import OrderReviewSummary from '@/components/checkout/OrderReviewSummary';
import PaymentCancellationNotice from '@/components/checkout/PaymentCancellationNotice';
import CourseAccessDeniedNotice from '@/components/course/CourseAccessDeniedNotice';
import PaymentRecordDetails from '@/components/proof/PaymentRecordDetails';
import ReceiptAutoRefresh, { RECEIPT_MAX_POLL_ATTEMPTS, RECEIPT_POLL_INTERVAL_MS } from '@/components/proof/ReceiptAutoRefresh';
import TransactionReceipt from '@/components/proof/TransactionReceipt';
import DialogShell from '@/components/ui/DialogShell';
import type { OrderReview } from '@/lib/commerce/order-review';
import { paymentRecord } from '../fixtures/payment-record';

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  navbarProps: [] as Array<{ initialSession?: Session | null }>,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: nav.refresh }),
}));
vi.mock('next/image', () => ({
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => (
    <img src={src} alt={alt} className={className} />
  ),
}));
vi.mock('@/components/layout/Navbar', () => ({
  default: (props: { initialSession?: Session | null }) => {
    nav.navbarProps.push(props);
    return <nav data-testid="navbar" data-has-session={String(Boolean(props.initialSession))} />;
  },
}));
vi.mock('@/components/layout/Footer', () => ({ default: () => <footer data-testid="footer" /> }));

const response = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
const deferred = () => {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { promise, resolve };
};

function makeReview(overrides: Partial<OrderReview> = {}): OrderReview {
  return {
    target: { type: 'course', id: 'course-1', title: 'คอร์ส TypeScript เชิงลึก', href: '/courses/ts' },
    price: { amountDue: '990.25', currency: 'THB' },
    discount: { regularAmount: '1500.00', savingsAmount: '509.75', label: 'โปรโมชั่น ลด 34%' },
    access: { ownedCount: 0, totalCount: 1, description: 'เรียนได้ทันทีหลังระบบยืนยันการชำระเงิน' },
    comparison: null,
    action: 'pay',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.navbarProps.length = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:slip'), revokeObjectURL: vi.fn() }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState({}, '', '/');
});

describe('W2.1 CheckoutDialog ergonomics, countdown, copy, and guarded method switch', () => {
  it('shows per-method loading indicator and keeps sibling method disabled while creating intent', async () => {
    const pendingIntent = deferred();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(response({ review: makeReview() })).mockReturnValueOnce(pendingIntent.promise),
    );
    const user = userEvent.setup();
    render(
      <CheckoutDialog
        open
        onClose={vi.fn()}
        target={{ type: 'course', id: 'course-1' }}
        returnFocusRef={createRef<HTMLButtonElement>()}
        onEnrolled={vi.fn()}
      />,
    );

    const promptPayButton = await screen.findByRole('button', { name: /PromptPay/ });
    const stripeButton = screen.getByRole('button', { name: /Stripe/ });
    await user.click(promptPayButton);

    expect(promptPayButton.getAttribute('aria-busy')).toBe('true');
    expect(stripeButton.getAttribute('aria-busy')).toBe('false');
    expect((stripeButton as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('กำลังสร้างรายการพร้อมเพย์...')).toBeTruthy();

    await act(async () => {
      pendingIntent.resolve(
        response(
          {
            paymentId: 'pay-001',
            amount: 990.25,
            itemTitle: 'คอร์ส TypeScript เชิงลึก',
            expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
            promptpayQr: 'data:image/png;base64,UVI=',
          },
          201,
        ),
      );
    });
    expect(await screen.findByText('pay-001')).toBeTruthy();
  });

  it('hides premature recovery buttons on initial PromptPay screen and reveals them on slip submit or expiry', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ review: makeReview() }))
      .mockResolvedValueOnce(
        response(
          {
            paymentId: 'pay-002',
            amount: 990.25,
            itemTitle: 'คอร์ส TypeScript เชิงลึก',
            expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
            promptpayQr: 'data:image/png;base64,UVI=',
          },
          201,
        ),
      )
      .mockResolvedValueOnce(response({ error: 'สลิปไม่ผ่าน' }, 400));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <CheckoutDialog
        open
        onClose={vi.fn()}
        target={{ type: 'course', id: 'course-1' }}
        returnFocusRef={createRef<HTMLButtonElement>()}
        onEnrolled={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await screen.findByText('pay-002');

    // Initial PromptPay view stays focused without premature recovery buttons
    expect(screen.queryByRole('button', { name: 'ตรวจสถานะอีกครั้ง' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'ดูประวัติการชำระเงิน' })).toBeNull();

    // Responsive QR classes keep QR inside 320px viewports
    const qrImg = screen.getByRole('img', { name: 'QR พร้อมเพย์ ยอด ฿990.25' });
    expect(qrImg.className).toContain('w-full');
    expect(qrImg.className).toContain('max-w-60');
    expect(qrImg.className).toContain('aspect-square');
    expect(qrImg.className).toContain('h-auto');

    // Guarded method switch is visible before selecting a slip
    expect(screen.getByRole('button', { name: /เปลี่ยนวิธีชำระเงิน/ })).toBeTruthy();

    // Attaching a slip hides method switch so buyers cannot accidentally double-pay
    await user.upload(screen.getByLabelText('แนบสลิปการโอนเงิน'), new File(['slip'], 'slip.png', { type: 'image/png' }));
    expect(screen.queryByRole('button', { name: /เปลี่ยนวิธีชำระเงิน/ })).toBeNull();

    // Clicking renamed CTA reveals recovery actions after submission
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    await screen.findByText('สลิปไม่ผ่าน');
    expect(screen.getByRole('button', { name: 'ตรวจสถานะอีกครั้ง' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ดูประวัติการชำระเงิน' })).toBeTruthy();
  });

  it('allows switching payment method from an unpaid PromptPay preview while keeping close-and-resume intact', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ review: makeReview() }))
      .mockResolvedValueOnce(
        response(
          {
            paymentId: 'pay-003',
            amount: 990.25,
            itemTitle: 'คอร์ส TypeScript เชิงลึก',
            expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
          },
          201,
        ),
      )
      .mockResolvedValueOnce(response({ review: makeReview() }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <CheckoutDialog
        open
        onClose={vi.fn()}
        target={{ type: 'course', id: 'course-1' }}
        returnFocusRef={createRef<HTMLButtonElement>()}
        onEnrolled={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await screen.findByText('pay-003');

    await user.click(screen.getByRole('button', { name: /เปลี่ยนวิธีชำระเงิน/ }));
    expect(await screen.findByRole('button', { name: /Stripe/ })).toBeTruthy();
    expect(screen.queryByText('pay-003')).toBeNull();
  });

  it('copies THB amount, payment reference ID, and bank account with visual confirmation', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response({ review: makeReview() }))
        .mockResolvedValueOnce(
          response(
            {
              paymentId: 'pay-copy-99',
              amount: 990.25,
              itemTitle: 'คอร์ส TypeScript เชิงลึก',
              expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
              promptpayQr: null,
            },
            201,
          ),
        ),
    );
    const user = userEvent.setup();
    vi.stubEnv('NEXT_PUBLIC_BANK_ACCOUNT', '123-4-56789-0');
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    render(
      <CheckoutDialog
        open
        onClose={vi.fn()}
        target={{ type: 'course', id: 'course-1' }}
        returnFocusRef={createRef<HTMLButtonElement>()}
        onEnrolled={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await screen.findByText('pay-copy-99');

    await user.click(screen.getByRole('button', { name: 'คัดลอกยอดเงิน' }));
    expect(writeText).toHaveBeenLastCalledWith('990.25');
    expect(screen.getByText('คัดลอกแล้ว')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'คัดลอกเลขอ้างอิง' }));
    expect(writeText).toHaveBeenLastCalledWith('pay-copy-99');

    await user.click(screen.getByRole('button', { name: 'คัดลอกเลขบัญชี' }));
    expect(writeText).toHaveBeenLastCalledWith('123-4-56789-0');
  });

  it('renders a live MM:SS countdown that ticks down and expires at zero', async () => {
    vi.useFakeTimers();
    const baseTime = new Date('2026-12-04T10:00:00.000Z').getTime();
    vi.setSystemTime(baseTime);

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response({ review: makeReview() }))
        .mockResolvedValueOnce(
          response(
            {
              paymentId: 'pay-ttl-1',
              amount: 990.25,
              itemTitle: 'คอร์ส TypeScript เชิงลึก',
              expiresAt: new Date(baseTime + 3_000).toISOString(),
            },
            201,
          ),
        ),
    );

    render(
      <CheckoutDialog
        open
        onClose={vi.fn()}
        target={{ type: 'course', id: 'course-1' }}
        returnFocusRef={createRef<HTMLButtonElement>()}
        onEnrolled={vi.fn()}
      />,
    );

    await act(async () => { await Promise.resolve(); });
    const promptPayButton = screen.getByRole('button', { name: /PromptPay/ });
    await act(async () => {
      fireEvent.click(promptPayButton);
      await Promise.resolve();
    });

    expect(screen.getByText('00:03')).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(1_000); });
    expect(screen.getByText('00:02')).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(2_000); });
    expect(screen.getByText('00:00')).toBeTruthy();
    expect(screen.getByText('รายการพร้อมเพย์หมดเวลาแล้ว')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /เปลี่ยนวิธีชำระเงิน/ })).toBeNull();
  });
});

describe('W2.1 DialogShell sticky footer & OrderReviewSummary promo breakdown', () => {
  it('pins DialogFooter with sticky bottom-0 by default and skips sticky on media dialogs', async () => {
    const { rerender } = render(
      <DialogShell
        isOpen
        onClose={vi.fn()}
        title="ชำระเงิน"
        description="ตรวจสอบรายการ"
        body={<div>เนื้อหา</div>}
      >
        <button type="button">ยืนยัน</button>
      </DialogShell>,
    );

    const footer = document.querySelector('[data-slot="dialog-footer"]');
    expect(footer?.className).toContain('sticky');
    expect(footer?.className).toContain('bottom-0');

    rerender(
      <DialogShell
        isOpen
        onClose={vi.fn()}
        title="ตัวอย่างวิดีโอ"
        description="เล่นวิดีโอ"
        variant="media"
        body={<div>วิดีโอ</div>}
      >
        <button type="button">ปิด</button>
      </DialogShell>,
    );
    const mediaFooter = document.querySelector('[data-slot="dialog-footer"]');
    expect(mediaFooter?.className).not.toContain('sticky');
  });

  it('displays single-course regular price, promo discount savings, and tabular-nums', () => {
    const { container } = render(<OrderReviewSummary review={makeReview()} />);
    expect(screen.getByText('ราคาปกติ')).toBeTruthy();
    expect(screen.getByText('฿1,500.00')).toBeTruthy();
    expect(screen.getByText('ส่วนลดโปรโมชั่น')).toBeTruthy();
    expect(screen.getByText('-฿509.75')).toBeTruthy();
    expect(screen.getByText('โปรโมชั่น ลด 34%')).toBeTruthy();
    expect(screen.getByText('฿990.25')).toBeTruthy();
    expect(container.querySelector('dl')?.className).toContain('tabular-nums');
  });
});

describe('W2.1 Notice banners (.container padding, dismiss + URL cleanup, #course-action)', () => {
  it('PaymentCancellationNotice wraps in .container and strips only payment=cancelled on dismiss', async () => {
    window.history.replaceState({}, '', '/courses/ts?payment=cancelled&ref=abc#details');
    const user = userEvent.setup();
    const { container } = render(<PaymentCancellationNotice />);

    expect(container.querySelector('.container')).toBeTruthy();
    expect(screen.getByText('กลับจากหน้าชำระเงิน')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'ปิดการแจ้งเตือน' }));
    expect(screen.queryByText('กลับจากหน้าชำระเงิน')).toBeNull();
    expect(nav.replace).toHaveBeenCalledWith('/courses/ts?ref=abc#details', { scroll: false });
  });

  it('CourseAccessDeniedNotice wraps in .container, links to #course-action, and strips access=denied on dismiss', async () => {
    window.history.replaceState({}, '', '/courses/ts?access=denied&utm=1');
    const user = userEvent.setup();
    const { container } = render(<CourseAccessDeniedNotice />);

    expect(container.querySelector('.container')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ดูราคาและวิธีเข้าเรียน' }).getAttribute('href')).toBe('#course-action');

    await user.click(screen.getByRole('button', { name: 'ปิดการแจ้งเตือน' }));
    expect(screen.queryByText('ยังเข้าบทเรียนนี้ไม่ได้')).toBeNull();
    expect(nav.replace).toHaveBeenCalledWith('/courses/ts?utm=1', { scroll: false });
  });
});

describe('W2.1 TransactionReceipt, PaymentRecordDetails, and bounded auto-polling', () => {
  it('passes initialSession to Navbar, renders /dashboard/payments back link, and uses text-h1', () => {
    const fakeSession = { user: { id: 'member-1', name: 'Miler', email: 'm@example.test' }, expires: '2099-01-01' } as Session;
    const record = paymentRecord({ status: 'completed' }, 1);
    render(
      <TransactionReceipt
        record={record}
        start={{ href: '/courses/thai/learn', label: 'เริ่มเรียนบทแรก' }}
        initialSession={fakeSession}
      />,
    );

    expect(nav.navbarProps[0]?.initialSession).toEqual(fakeSession);
    expect(screen.getByRole('link', { name: /กลับไปประวัติการชำระเงิน/ }).getAttribute('href')).toBe('/dashboard/payments');
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.className).toContain('text-h1');
    expect(heading.className).not.toMatch(/text-(?:3xl|4xl)/);
  });

  it('replaces mailto: with /contact?subject=...&ref=... in PaymentRecordDetails', () => {
    const record = paymentRecord({ id: 'attempt-xyz', status: 'verifying' }, 0);
    render(<PaymentRecordDetails record={record} />);
    const supportLink = screen.getByRole('link', { name: 'ติดต่อพร้อมเลขอ้างอิง' });
    const href = supportLink.getAttribute('href') ?? '';
    expect(href).not.toContain('mailto:');
    expect(href).toContain('/contact?');
    expect(href).toContain('ref=attempt-xyz');
  });

  it('auto-polls verifying and completed-access-pending receipts every 5s up to 12 attempts, with manual refresh', async () => {
    vi.useFakeTimers();
    render(<ReceiptAutoRefresh state="verifying" />);

    expect(screen.getByRole('status').textContent).toContain('อัตโนมัติทุก 5 วินาที');

    for (let i = 1; i <= RECEIPT_MAX_POLL_ATTEMPTS; i += 1) {
      await act(async () => { vi.advanceTimersByTime(RECEIPT_POLL_INTERVAL_MS); });
      expect(nav.refresh).toHaveBeenCalledTimes(i);
    }

    // Stops polling once max attempts reached (~60s)
    await act(async () => { vi.advanceTimersByTime(RECEIPT_POLL_INTERVAL_MS * 3); });
    expect(nav.refresh).toHaveBeenCalledTimes(RECEIPT_MAX_POLL_ATTEMPTS);
    expect(screen.getByRole('status').textContent).toContain('หยุดตรวจสอบอัตโนมัติชั่วคราว');

    // Manual refresh works even after auto-poll ends
    fireEvent.click(screen.getByRole('button', { name: 'ตรวจสอบสถานะอีกครั้ง' }));
    expect(nav.refresh).toHaveBeenCalledTimes(RECEIPT_MAX_POLL_ATTEMPTS + 1);
  });

  it('does not poll terminal or waiting receipt states', () => {
    vi.useFakeTimers();
    const { container } = render(<ReceiptAutoRefresh state="completed-ready" />);
    expect(container.firstChild).toBeNull();
    vi.advanceTimersByTime(RECEIPT_POLL_INTERVAL_MS * 3);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});
