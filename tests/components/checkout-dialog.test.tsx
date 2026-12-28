// @vitest-environment jsdom

import { createRef, type ReactNode } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CheckoutDialog from '@/components/checkout/CheckoutDialog';
import { paymentRecord } from '../fixtures/payment-record';
import { neverAnswers, waitMs } from '../fixtures/silent-server';
import type { OrderReview } from '@/lib/commerce/order-review';

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: navigation.push }) }));
vi.mock('next/image', () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }));
vi.mock('@/components/ui/DialogShell', () => ({ default: ({ isOpen, title, body, children, onClose }: { isOpen: boolean; title: string; body: ReactNode; children: ReactNode; onClose: () => void }) => isOpen ? <section role="dialog" aria-label={title}><button onClick={onClose}>Close</button>{body}{children}</section> : null }));

const response = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
const deferred = () => { let resolve!: (value: Response) => void; const promise = new Promise<Response>((done) => { resolve = done; }); return { promise, resolve }; };
const intent = { paymentId: 'attempt-1', amount: 990.25, itemTitle: 'รายการภาษาไทย', expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString() };
const completed = { canSubmitSlip: false, presentation: { payment: { state: 'completed-ready', heading: 'พร้อมเรียน', description: 'ยืนยันแล้ว' } } };
const enrolled = vi.fn();
const close = vi.fn();

function review(type: 'course' | 'bundle', overrides: Partial<OrderReview> = {}): OrderReview {
  return {
    target: { type, id: 'product-1', title: 'รายการภาษาไทย', href: '/courses/thai' },
    price: { amountDue: '990.25', currency: 'THB' },
    action: 'pay',
    access: { ownedCount: 0, totalCount: 1, description: 'ได้รับสิทธิ์เมื่อระบบยืนยันแล้ว' },
    comparison: type === 'bundle' ? { separate: '1500.00', label: 'ประหยัด ฿509.75' } : null,
    ...overrides,
  };
}
function mount(type: 'course' | 'bundle') {
  return render(<CheckoutDialog open onClose={close} target={{ type, id: 'product-1' }} returnFocusRef={createRef<HTMLButtonElement>()} onEnrolled={enrolled} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe.each(['course', 'bundle'] as const)('%s order review and payment', (type) => {
  const body = type === 'course' ? { courseId: 'product-1' } : { bundleId: 'product-1' };
  const slipEndpoint = type === 'course' ? '/api/slip/verify' : '/api/bundles/slip/verify';
  const stripeEndpoint = type === 'course' ? '/api/stripe/checkout' : '/api/stripe/bundle-checkout';

  it('waits for authoritative review and keeps method actions locked during creation', async () => {
    const pendingReview = deferred();
    const pendingIntent = deferred();
    const fetchMock = vi.fn().mockReturnValueOnce(pendingReview.promise).mockReturnValueOnce(pendingIntent.promise);
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); mount(type);
    expect(screen.queryByRole('button', { name: /PromptPay/ })).toBeNull();
    await act(async () => pendingReview.resolve(response({ review: review(type) })));
    expect(await screen.findAllByText('฿990.25')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /PromptPay/ }));
    expect((screen.getByRole('button', { name: /Stripe/ }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenLastCalledWith('/api/promptpay/intents', expect.objectContaining({ body: JSON.stringify({ ...body, expectedAmount: '990.25' }) }));
    await act(async () => pendingIntent.resolve(response(intent, 201)));
    expect(await screen.findByText('attempt-1')).toBeTruthy();
    expect(screen.getByText(/เวลาไทย/)).toBeTruthy();
    expect(screen.getByText(/ข้อมูลส่วนบุคคล/)).toBeTruthy();
  });

  it('offers PromptPay first and says what happens next for each method', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })));
    mount(type);
    const methods = within(await screen.findByRole('group', { name: 'ช่องทางชำระเงิน' })).getAllByRole('button');
    expect(methods.map((button) => button.textContent)).toEqual([
      'พร้อมเพย์ (PromptPay)โอนผ่านแอปธนาคาร แล้วแนบสลิปให้ระบบตรวจไม่มีค่าธรรมเนียม · เปิดสิทธิ์ทันทีหลังตรวจสลิป',
      'บัตรเครดิต / เดบิตกรอกบัตรบนหน้าชำระเงินของ Stripe แล้วระบบพากลับมาที่นี่ยืนยันอัตโนมัติ · เปิดสิทธิ์ทันทีหลังชำระสำเร็จ',
    ]);
    expect(screen.getByRole('dialog', { name: 'เลือกช่องทางชำระเงิน' })).toBeTruthy();
    expect(screen.queryByText(/ฟรี/)).toBeNull();
  });

  it('shows the amount-embedded PromptPay QR instead of the bank account when the server returns one', async () => {
    const qr = 'data:image/png;base64,UVI=';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response({ ...intent, promptpayQr: qr }, 201)));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    expect((await screen.findByRole('img', { name: 'QR พร้อมเพย์ ยอด ฿990.25' })).getAttribute('src')).toBe(qr);
    expect(screen.getByRole('link', { name: /บันทึกรูป QR/ }).getAttribute('href')).toBe(qr);
    expect(screen.queryByText('เลขบัญชี')).toBeNull();
    expect(screen.getByLabelText('แนบสลิปการโอนเงิน').getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText(/ไม่ใช่รูป QR ด้านบน/)).toBeTruthy();
  });

  it('says so when the server returns the attempt the buyer already had open', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response({ ...intent, resumed: true })));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    expect(await screen.findByText('attempt-1')).toBeTruthy();
    expect(screen.getByText('คุณมีรายการนี้ค้างอยู่')).toBeTruthy();
    expect(screen.getByText(/ถ้าโอนเงินแล้ว ให้แนบสลิปด้านล่างได้เลย อย่าโอนซ้ำ/)).toBeTruthy();
    expect(screen.getByLabelText('แนบสลิปการโอนเงิน')).toBeTruthy();
  });

  it('does not mention an earlier attempt when the attempt is new', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response({ ...intent, resumed: false }, 201)));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    expect(await screen.findByText('attempt-1')).toBeTruthy();
    expect(screen.queryByText('คุณมีรายการนี้ค้างอยู่')).toBeNull();
  });

  it('falls back to the bank account when no PromptPay QR is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_BANK_ACCOUNT', '123-4-56789-0');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response({ ...intent, promptpayQr: null }, 201)));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    expect(await screen.findByText('เลขบัญชี')).toBeTruthy();
    expect(screen.getByText('123-4-56789-0')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /QR พร้อมเพย์/ })).toBeNull();
    expect(screen.queryByText(/ไม่ใช่รูป QR/)).toBeNull();
  });

  it('never renders a placeholder xxx bank account or copy button when neither QR nor bank account is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_BANK_ACCOUNT', '');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response({ ...intent, promptpayQr: null }, 201)));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    expect(await screen.findByText('ยังไม่พร้อมแสดงรายละเอียดโอนพร้อมเพย์')).toBeTruthy();
    expect(screen.queryByText('xxx-x-xxxxx-x')).toBeNull();
    expect(screen.queryByRole('button', { name: 'คัดลอกเลขบัญชี' })).toBeNull();
  });

  it('retains the exact attempt on close/reopen and retries a rejected slip without another payment', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response(intent, 201))
      .mockResolvedValueOnce(response({ error: 'สลิปไม่ตรงรายการ' }, 400)).mockResolvedValueOnce(response({ success: true })).mockResolvedValueOnce(response(completed));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); const mounted = mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.click(await screen.findByRole('button', { name: 'ปิดและเก็บรายการไว้' }));
    const props = { onClose: close, target: { type, id: 'product-1' }, returnFocusRef: createRef<HTMLButtonElement>(), onEnrolled: enrolled };
    mounted.rerender(<CheckoutDialog {...props} open={false} />);
    mounted.rerender(<CheckoutDialog {...props} open />);
    expect(screen.getByText('attempt-1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Stripe/ })).toBeNull();
    await user.upload(screen.getByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    expect(await screen.findByText('สลิปไม่ตรงรายการ')).toBeTruthy();
    expect(enrolled).not.toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    await waitFor(() => expect(enrolled).toHaveBeenCalledTimes(1));
    // A paid PromptPay attempt ends on its own receipt, as a card payment does after Stripe.
    expect(navigation.push).toHaveBeenCalledWith('/dashboard/payments/attempt-1');
    const calls = fetchMock.mock.calls.filter(([url]) => url === slipEndpoint);
    expect(calls).toHaveLength(2);
    for (const [, options] of calls) expect((options.body as FormData).get('paymentId')).toBe('attempt-1');
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/promptpay/intents')).toHaveLength(1);
  });

  it('blocks duplicate payment and slip submission after a timeout until owner-checked status permits retry', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response(intent, 201))
      .mockResolvedValueOnce(response({ error: 'timeout' }, 503))
      .mockResolvedValueOnce(response({ canSubmitSlip: false, presentation: { payment: { state: 'verifying', heading: 'กำลังตรวจสอบ', description: 'อย่าชำระซ้ำ' } } }))
      .mockResolvedValueOnce(response({ canSubmitSlip: true, presentation: { payment: { state: 'pending', heading: 'รอแนบสลิป', description: 'ใช้รายการเดิม' } } }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.webp', { type: 'image/webp' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    await screen.findByText(/ผลการตรวจสอบยังไม่ยืนยัน/);
    expect(screen.queryByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'ตรวจสถานะอีกครั้ง' }));
    expect(await screen.findByText('กำลังตรวจสอบ')).toBeTruthy();
    expect(enrolled).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'ตรวจสถานะอีกครั้ง' }));
    expect(await screen.findByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' })).toBeTruthy();
    expect(fetchMock).toHaveBeenLastCalledWith('/api/promptpay/intents?paymentId=attempt-1', { cache: 'no-store', signal: expect.any(AbortSignal) });
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it('sends the buyer to the receipt when a status check finds the attempt paid', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response(intent, 201))
      .mockResolvedValueOnce(response({ error: 'timeout' }, 503))
      .mockResolvedValueOnce(response(completed));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    await user.click(await screen.findByRole('button', { name: 'ตรวจสถานะอีกครั้ง' }));
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith('/dashboard/payments/attempt-1'));
    expect(enrolled).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalled();
  });

  it('rejects oversize/unsupported slips, locks verifying, and grants no access while pending', async () => {
    const verification = deferred();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response(intent, 201)).mockReturnValueOnce(verification.promise).mockResolvedValueOnce(response(completed)));
    const user = userEvent.setup({ applyAccept: false }); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    const input = await screen.findByLabelText<HTMLInputElement>('แนบสลิปการโอนเงิน');
    await user.upload(input, new File(['bad'], 'bad.svg', { type: 'image/svg+xml' }));
    expect(await screen.findByText('รองรับเฉพาะไฟล์ JPG, PNG, WEBP เท่านั้น')).toBeTruthy();
    await user.upload(input, new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    expect(screen.getByText('ไฟล์ต้องมีขนาดไม่เกิน 5MB')).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
    await user.upload(input, new File(['test'], 'test.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    expect(input.disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'กำลังตรวจสอบสลิป...' }) as HTMLButtonElement).disabled).toBe(true);
    expect(enrolled).not.toHaveBeenCalled();
    await act(async () => verification.resolve(response({ success: true })));
  });

  it('localizes known English checkout API errors into Thai', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ review: review(type) }))
      .mockResolvedValueOnce(response({ error: type === 'bundle' ? 'BUNDLE_NOT_READY' : 'Unauthorized' }, 409));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    mount(type);
    await user.click(await screen.findByRole('button', { name: /Stripe/ }));
    expect(
      await screen.findByText(
        type === 'bundle'
          ? 'ชุดคอร์สนี้ยังไม่พร้อมเปิดให้ลงทะเบียนเรียน กรุณากลับมาตรวจสอบอีกครั้งภายหลัง'
          : 'กรุณาเข้าสู่ระบบก่อนดำเนินการ',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('BUNDLE_NOT_READY')).toBeNull();
    expect(screen.queryByText('Unauthorized')).toBeNull();
  });

  it('requires a fresh review after Stripe rejects the reviewed price', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response({ error: 'ราคาเปลี่ยนแปลง' }, 409));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /Stripe/ }));
    expect(await screen.findByText('ราคาเปลี่ยนแปลง')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /PromptPay/ })).toBeNull();
    expect(fetchMock).toHaveBeenLastCalledWith(stripeEndpoint, expect.objectContaining({ body: JSON.stringify({ ...body, expectedAmount: '990.25' }) }));
    expect(screen.getByRole('button', { name: 'ตรวจสอบรายการอีกครั้ง' })).toBeTruthy();
  });

  it('takes the slip of an expired attempt without showing how to transfer again', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review(type) }))
      .mockResolvedValueOnce(response({ ...intent, expiresAt: '2020-01-01T00:00:00.000Z', promptpayQr: 'data:image/png;base64,UVI=' }, 201))
      .mockResolvedValueOnce(response({ success: true })).mockResolvedValueOnce(response(completed));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    expect(await screen.findByText('รายการพร้อมเพย์หมดเวลาแล้ว')).toBeTruthy();
    expect(screen.queryByText('เลขบัญชี')).toBeNull();
    expect(screen.queryByRole('img', { name: /QR พร้อมเพย์/ })).toBeNull();
    expect(screen.queryByText(/ไม่ใช่รูป QR ด้านบน/)).toBeNull();
    await user.upload(screen.getByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith('/dashboard/payments/attempt-1'));
    expect((fetchMock.mock.calls[2][1].body as FormData).get('paymentId')).toBe('attempt-1');
  });

  it('offers the team right away when a slip is refused, while the attempt is still open', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response(intent, 201)).mockResolvedValueOnce(response({ error: 'สลิปนี้เคยส่งตรวจแล้ว อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง' }, 400)));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
    expect(screen.queryByRole('link', { name: 'ติดต่อพร้อมเลขอ้างอิง' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    expect((await screen.findByRole('link', { name: 'ติดต่อพร้อมเลขอ้างอิง' })).getAttribute('href')).toContain('ref=attempt-1');
  });

  it('does not ask for a slip while an expired attempt is being checked or was already taken', async () => {
    const verification = deferred();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response({ ...intent, expiresAt: '2020-01-01T00:00:00.000Z' }, 201)).mockReturnValueOnce(verification.promise)
      .mockResolvedValueOnce(response({ canSubmitSlip: false, presentation: { payment: { state: 'verifying', heading: 'กำลังตรวจสอบการชำระเงิน', description: 'ระบบรับรายการไว้แล้ว' } } })));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    expect(screen.queryByText('รายการพร้อมเพย์หมดเวลาแล้ว')).toBeNull();
    await act(async () => verification.resolve(response({ error: 'timeout' }, 503)));
    await user.click(screen.getByRole('button', { name: 'ตรวจสถานะอีกครั้ง' }));
    expect(await screen.findByText('กำลังตรวจสอบการชำระเงิน')).toBeTruthy();
    expect(screen.queryByText('รายการพร้อมเพย์หมดเวลาแล้ว')).toBeNull();
  });

  it('says what is missing when the buyer presses verify without a slip', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response(intent, 201));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup({ applyAccept: false }); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.click(await screen.findByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    expect(screen.getByText('แนบรูปสลิปก่อน แล้วกดตรวจสอบอีกครั้ง')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('แนบสลิปการโอนเงิน'));
    await user.upload(screen.getByLabelText('แนบสลิปการโอนเงิน'), new File(['%PDF'], 'slip.pdf', { type: 'application/pdf' }));
    expect(screen.getByText('แนบไฟล์ PDF ไม่ได้ ให้แคปหน้าจอสลิปแล้วแนบเป็นรูปแทน')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    [401, { error: 'Unauthorized' }, 'กรุณาเข้าสู่ระบบก่อนดำเนินการ'],
    [413, { error: 'ไฟล์ต้องมีขนาดไม่เกิน 5MB' }, 'ไฟล์ต้องมีขนาดไม่เกิน 5MB'],
    [429, { error: 'Too many requests. Please try again later.', retryAfter: 601 }, 'ส่งสลิปหลายครั้งเกินไป กรุณารออีก 11 นาทีแล้วลองใหม่ ไม่ต้องโอนซ้ำ'],
  ] as const)('keeps the slip and says why when the server answers %s before touching the payment', async (status, answer, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response(intent, 201)).mockResolvedValueOnce(response(answer, status)));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('img', { name: 'สลิปที่เลือก' })).toBeTruthy();
  });

  it('sends the buyer to the team when the attempt is too old for a slip', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review(type) })).mockResolvedValueOnce(response(intent, 201)).mockResolvedValueOnce(response({ error: 'PAYMENT_INTENT_EXPIRED' }, 410)));
    const user = userEvent.setup(); mount(type);
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    expect(await screen.findByText('รายการนี้เลยเวลารับสลิปแล้ว อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ติดต่อพร้อมเลขอ้างอิง' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' })).toBeNull();
  });
});

it('uses the explicit free-enrollment endpoint only for a server-confirmed free course', async () => {
  const enrollment = deferred();
  const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review('course', { price: { amountDue: '0.00', currency: 'THB' }, action: 'enroll-free' }) })).mockReturnValueOnce(enrollment.promise);
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup(); mount('course');
  await user.click(await screen.findByRole('button', { name: 'ยืนยันลงทะเบียนเรียนฟรี' }));
  expect(screen.getByRole('dialog', { name: 'ลงทะเบียนเรียนฟรี' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Stripe/ })).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(fetchMock).toHaveBeenLastCalledWith('/api/enroll', expect.objectContaining({ body: JSON.stringify({ courseId: 'product-1' }) }));
  expect(enrolled).not.toHaveBeenCalled();
  await act(async () => enrollment.resolve(response({ success: true })));
  expect(enrolled).toHaveBeenCalledTimes(1);
});

it('does not claim learning access from a successful slip response while access is still pending', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review('course') })).mockResolvedValueOnce(response(intent, 201))
    .mockResolvedValueOnce(response({ success: true, alreadyFulfilled: true }))
    .mockResolvedValueOnce(response({ canSubmitSlip: false, presentation: { payment: { state: 'completed-access-pending', heading: 'ชำระแล้ว กำลังเปิดสิทธิ์', description: 'อย่าชำระซ้ำ' } } })));
  const user = userEvent.setup(); mount('course');
  await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
  await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
  await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
  expect(await screen.findByText('ชำระแล้ว กำลังเปิดสิทธิ์')).toBeTruthy();
  expect(enrolled).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' })).toBeNull();
});

it('recovers an uncertain free enrollment by reading current ownership rather than prompting for payment', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review('course', { action: 'enroll-free', price: { amountDue: '0.00', currency: 'THB' } }) }))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(response({ review: review('course', { action: 'owned' }) }));
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup(); mount('course');
  await user.click(await screen.findByRole('button', { name: 'ยืนยันลงทะเบียนเรียนฟรี' }));
  expect(await screen.findByText(/ยังยืนยันผลการลงทะเบียนไม่ได้/)).toBeTruthy();
  expect(enrolled).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'ตรวจสอบรายการอีกครั้ง' }));
  expect(await screen.findByRole('link', { name: 'ไปการเรียนของฉัน' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'ดูประวัติการชำระเงิน' })).toBeNull();
});

describe.each(['course', 'bundle'] as const)('%s history resumption', (type) => {
  function mountResume() { return render(<CheckoutDialog open onClose={close} target={{ type, id: type === 'course' ? 'course-1' : 'bundle-1' }} resumePaymentId="attempt-1" returnFocusRef={createRef<HTMLButtonElement>()} onEnrolled={enrolled} />); }
  function status(canSubmitSlip: boolean, state: 'pending' | 'verifying' | 'completed' = 'pending') {
    return { ...paymentRecord({ method: 'promptpay', status: state, ...(type === 'bundle' ? { bundleId: 'bundle-1', courseId: null } : {}) }), canSubmitSlip };
  }
  it('rechecks the exact attempt before enabling upload and never creates a quote, bank prompt or new payment', async () => {
    const pending = deferred();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue(response({ error: 'สลิปไม่ผ่าน' }, 400));
    vi.stubGlobal('fetch', fetchMock); const user = userEvent.setup(); mountResume();
    expect(screen.queryByLabelText('แนบสลิปการโอนเงิน')).toBeNull();
    await act(async () => pending.resolve(response(status(true))));
    await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['proof'], 'proof.png', { type: 'image/png' }));
    expect(screen.queryByText('เลขบัญชี')).toBeNull();
    expect(screen.queryByRole('button', { name: /Stripe/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    await screen.findByText('สลิปไม่ผ่าน');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/promptpay/intents?paymentId=attempt-1');
    expect((fetchMock.mock.calls[1][1].body as FormData).get('paymentId')).toBe('attempt-1');
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/checkout/review' || url === '/api/promptpay/intents')).toBe(false);
  });
  it('allows revealing the exact PromptPay QR on opt-in when resuming an unpaid attempt without showing bank prompt or Stripe', async () => {
    const qr = 'data:image/png;base64,UVI=';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ ...status(true), promptpayQr: qr })));
    const user = userEvent.setup();
    mountResume();
    const toggle = await screen.findByRole('button', { name: 'ยังไม่ได้โอนเงิน? ดู QR พร้อมเพย์ของรายการเดิมนี้' });
    expect(screen.queryByRole('img', { name: /QR พร้อมเพย์/ })).toBeNull();
    expect(screen.queryByText('เลขบัญชี')).toBeNull();
    expect(screen.queryByRole('button', { name: /Stripe/ })).toBeNull();
    await user.click(toggle);
    expect((await screen.findByRole('img', { name: /QR พร้อมเพย์/ })).getAttribute('src')).toBe(qr);
    expect(screen.getByText(/หากโอนเงินแล้วให้ข้ามไปแนบสลิปด้านล่าง อย่าโอนซ้ำ/)).toBeTruthy();
  });
  it('takes the slip of an expired attempt from history, says so once and offers no QR', async () => {
    const expired = paymentRecord({ method: 'promptpay', status: 'pending', createdAt: new Date(Date.now() - 45 * 60 * 1000), ...(type === 'bundle' ? { bundleId: 'bundle-1', courseId: null } : {}) });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ ...expired, canSubmitSlip: true, promptpayQr: null })));
    mountResume();
    expect(await screen.findByLabelText('แนบสลิปการโอนเงิน')).toBeTruthy();
    expect(screen.getAllByText('รายการพร้อมเพย์หมดเวลาแล้ว')).toHaveLength(1);
    expect(screen.getByText(/เริ่มรายการใหม่จากหน้าสินค้า/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /ดู QR พร้อมเพย์/ })).toBeNull();
    expect(screen.queryByText('เลขบัญชี')).toBeNull();
  });
  it.each(['verifying', 'completed'] as const)('does not expose slip upload if fresh status is %s', async (state) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(status(false, state)))); mountResume();
    await screen.findByText('attempt-1');
    expect(screen.queryByLabelText('แนบสลิปการโอนเงิน')).toBeNull();
    expect(screen.queryByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' })).toBeNull();
  });
  it('keeps a foreign or expired/missing resume failure out of new checkout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: 'Not found' }, 404))); mountResume();
    await screen.findByText(/ยังเปิดรายการเดิมไม่ได้/);
    expect(screen.queryByRole('button', { name: /Stripe/ })).toBeNull();
    expect(screen.queryByLabelText('แนบสลิปการโอนเงิน')).toBeNull();
  });
});

// F-104: a request that never got an answer locked the dialog open with no message.
describe('a server that never answers', () => {
  const fakeUser = () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  };

  it.each([['PromptPay', /PromptPay/], ['Stripe', /Stripe/]] as const)('stops waiting for a %s start, frees the dialog and never offers a second payment', async (_method, button) => {
    const user = fakeUser();
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ review: review('course') })).mockImplementation(neverAnswers);
    vi.stubGlobal('fetch', fetchMock); mount('course');
    await user.click(await screen.findByRole('button', { name: button }));
    await waitMs(15_000);
    // The server may still create the attempt, so the dialog keeps waiting for now.
    expect(screen.queryByText(/อย่าชำระซ้ำ/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).not.toHaveBeenCalled();

    await waitMs(6_000);
    expect(screen.getByText(/ยังยืนยันผลรายการไม่ได้ อย่าชำระซ้ำ/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ดูประวัติการชำระเงิน' }).getAttribute('href')).toBe('/dashboard/payments');
    expect(screen.queryByRole('group', { name: 'ช่องทางชำระเงิน' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'ตรวจสอบรายการอีกครั้ง' })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('lets the buyer reload an order review that never arrived', async () => {
    const user = fakeUser();
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(neverAnswers).mockImplementationOnce(neverAnswers).mockResolvedValueOnce(response({ review: review('course') })));
    mount('course');
    await waitMs(21_000);
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบรายการอีกครั้ง' }));
    await waitMs(21_000);
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบรายการอีกครั้ง' }));
    expect(await screen.findByRole('group', { name: 'ช่องทางชำระเงิน' })).toBeTruthy();
  });

  it('reads ownership again after a free enrollment that never answered', async () => {
    const user = fakeUser();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review('course', { action: 'enroll-free', price: { amountDue: '0.00', currency: 'THB' } }) }))
      .mockImplementationOnce(neverAnswers).mockResolvedValueOnce(response({ review: review('course', { action: 'owned' }) })));
    mount('course');
    await user.click(await screen.findByRole('button', { name: 'ยืนยันลงทะเบียนเรียนฟรี' }));
    await waitMs(21_000);
    expect(enrolled).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบรายการอีกครั้ง' }));
    expect(await screen.findByRole('link', { name: 'ไปการเรียนของฉัน' })).toBeTruthy();
  });

  it('keeps the attempt and its reference when a status check never answers', async () => {
    const user = fakeUser();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ review: review('course') })).mockResolvedValueOnce(response(intent, 201))
      .mockResolvedValueOnce(response({ error: 'timeout' }, 503)).mockImplementation(neverAnswers));
    mount('course');
    await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
    await user.upload(await screen.findByLabelText('แนบสลิปการโอนเงิน'), new File(['test'], 'test.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' }));
    await user.click(await screen.findByRole('button', { name: 'ตรวจสถานะอีกครั้ง' }));
    await waitMs(21_000);
    expect(screen.getByText(/ยังตรวจสอบสถานะไม่ได้ อย่าชำระซ้ำ/)).toBeTruthy();
    expect(screen.getByText('attempt-1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'ตรวจสอบสลิปและยืนยัน' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'ปิดและเก็บรายการไว้' }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('offers to check an earlier attempt again when reopening it never answers', async () => {
    const user = fakeUser();
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(neverAnswers).mockResolvedValueOnce(response({ ...paymentRecord({ method: 'promptpay', status: 'pending' }), canSubmitSlip: true })));
    render(<CheckoutDialog open onClose={close} target={{ type: 'course', id: 'course-1' }} resumePaymentId="attempt-1" returnFocusRef={createRef<HTMLButtonElement>()} onEnrolled={enrolled} />);
    await waitMs(21_000);
    expect(screen.getByText(/ยังเปิดรายการเดิมไม่ได้/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'ตรวจสอบรายการเดิมอีกครั้ง' }));
    expect(await screen.findByLabelText('แนบสลิปการโอนเงิน')).toBeTruthy();
  });
});
