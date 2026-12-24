// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import EnrollButton from '@/components/course/EnrollButton';
import { rememberBuyIntent, takeBuyIntent } from '@/components/checkout/buy-intent';
import { neverAnswers, waitMs } from '../fixtures/silent-server';

const mocks = vi.hoisted(() => ({ push: vi.fn(), member: true, sessionFailed: false, update: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: mocks.member ? { user: { id: 'member-1' } } : null, status: mocks.sessionFailed ? 'error' : mocks.member ? 'authenticated' : 'unauthenticated', update: mocks.update }) }));
vi.mock('@/components/analytics/analytics-client', () => ({ trackClientAnalyticsEvent: vi.fn() }));
const response = (body: unknown, ok = true, status = ok ? 200 : 500) => ({ ok, status, json: async () => body }) as Response;
beforeEach(() => { vi.clearAllMocks(); mocks.member = true; mocks.sessionFailed = false; window.localStorage.clear(); });
const courseReview = { review: {
  target: { type: 'course', id: 'course-1', title: 'คอร์สจาก server', href: '/courses/typescript' },
  price: { amountDue: '990.25', currency: 'THB' },
  comparison: null, access: { ownedCount: 0, totalCount: 1, description: 'ยืนยันแล้วจึงมีสิทธิ์เรียน' }, action: 'pay',
} };
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('preserves the exact Course destination when a visitor starts checkout', async () => {
  mocks.member = false;
  const user = userEvent.setup();
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} />);
  await user.click(await screen.findByRole('button', { name: /ซื้อคอร์สนี้/ }));
  expect(mocks.push).toHaveBeenCalledWith('/login?callbackUrl=/courses/typescript');
  // The Course page opens checkout for this buyer once they are back signed in.
  expect(takeBuyIntent({ type: 'course', id: 'course-1' })).toBe(true);
});

it('opens the order review without a second press when a buyer returns signed in', async () => {
  rememberBuyIntent({ type: 'course', id: 'course-1' });
  const fetchMock = vi.fn().mockResolvedValueOnce(response({ enrolled: false })).mockResolvedValueOnce(response(courseReview));
  vi.stubGlobal('fetch', fetchMock);
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} />);
  expect(await screen.findByText('คอร์สจาก server')).toBeTruthy();
  expect(fetchMock).toHaveBeenLastCalledWith('/api/checkout/review', expect.objectContaining({ body: JSON.stringify({ courseId: 'course-1' }) }));
  expect(takeBuyIntent({ type: 'course', id: 'course-1' })).toBe(false);
});

it('does not open checkout for a learner who already owns the Course, and forgets the intent', async () => {
  rememberBuyIntent({ type: 'course', id: 'course-1' });
  const fetchMock = vi.fn().mockResolvedValueOnce(response({ enrolled: true }));
  vi.stubGlobal('fetch', fetchMock);
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} />);
  expect(await screen.findByRole('button', { name: 'เข้าเรียน' })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(window.localStorage.length).toBe(0);
});

it('keeps free enrollment server-authoritative and updates the learning action after success', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(response({ enrolled: false })).mockResolvedValueOnce(response({ success: true }));
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup(); const changed = vi.fn();
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={0} onEnrollmentChange={changed} />);
  await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนเรียนฟรี' }));
  await user.click(await screen.findByRole('button', { name: 'เข้าเรียน' }));
  expect(fetchMock).toHaveBeenLastCalledWith('/api/enroll', expect.objectContaining({ body: JSON.stringify({ courseId: 'course-1' }) }));
  // A fresh enrollment has no progress to show yet.
  expect(changed).toHaveBeenLastCalledWith(true, null);
  expect(mocks.push).toHaveBeenCalledWith('/courses/typescript/learn');
});

it('shows a server rejection without granting course access', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ enrolled: false })).mockResolvedValueOnce(response({ error: 'ยังลงทะเบียนไม่ได้' }, false)));
  const user = userEvent.setup();
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={0} />);
  await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนเรียนฟรี' }));
  expect(await screen.findByText('ยังลงทะเบียนไม่ได้')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'เข้าเรียน' })).toBeNull();
});

it('opens the shared authoritative order review for a paid Course', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(response({ enrolled: false })).mockResolvedValueOnce(response({ review: {
    target: { type: 'course', id: 'course-1', title: 'คอร์สจาก server', href: '/courses/typescript' },
    price: { amountDue: '990.25', currency: 'THB' },
    comparison: null, access: { ownedCount: 0, totalCount: 1, description: 'ยืนยันแล้วจึงมีสิทธิ์เรียน' }, action: 'pay',
  } }));
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} />);
  await user.click(await screen.findByRole('button', { name: /ซื้อคอร์สนี้/ }));
  expect(await screen.findByText('คอร์สจาก server')).toBeTruthy();
  expect(screen.getAllByText('฿990.25')).toHaveLength(1);
  expect(fetchMock).toHaveBeenLastCalledWith('/api/checkout/review', expect.objectContaining({ body: JSON.stringify({ courseId: 'course-1' }) }));
});

it('shows a retry state instead of a purchase CTA when /api/enrollments/check fails, and recovers on retry', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(response({ error: 'Database error' }, false, 500))
    .mockResolvedValueOnce(response({ enrolled: true }));
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  const changed = vi.fn();

  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} onEnrollmentChange={changed} />);

  expect(await screen.findByText('ยังตรวจสอบสิทธิ์เรียนไม่ได้')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /ซื้อคอร์สนี้/ })).toBeNull();

  await user.click(screen.getByRole('button', { name: 'ตรวจสอบสิทธิ์อีกครั้ง' }));
  expect(await screen.findByRole('button', { name: 'เข้าเรียน' })).toBeTruthy();
  expect(changed).toHaveBeenLastCalledWith(true, null);
});

it('keeps an open CheckoutDialog mounted if the session briefly flickers to null', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(response({ enrolled: false }))
    .mockResolvedValueOnce(response(courseReview))
    .mockResolvedValueOnce(response({
      paymentId: 'attempt-keep-1',
      amount: 990.25,
      itemTitle: 'คอร์สจาก server',
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      promptpayQr: null,
    }, true, 201));
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();

  const view = render(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} />);
  await user.click(await screen.findByRole('button', { name: /ซื้อคอร์สนี้/ }));
  await user.click(await screen.findByRole('button', { name: /PromptPay/ }));
  expect(await screen.findByText('attempt-keep-1')).toBeTruthy();

  // Simulate a transient session drop while the dialog stays open.
  mocks.member = false;
  view.rerender(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} />);
  expect(screen.getByText('attempt-keep-1')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Stripe/ })).toBeNull();
});

it('offers a retry when the enrollment check never answers, and keeps the remembered purchase', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  rememberBuyIntent({ type: 'course', id: 'course-1' });
  vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(neverAnswers).mockResolvedValueOnce(response({ enrolled: false })).mockResolvedValue(response(courseReview)));
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} />);
  await waitMs(21_000);
  expect(screen.getByText('ยังตรวจสอบสิทธิ์เรียนไม่ได้')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /ซื้อคอร์สนี้/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'ตรวจสอบสิทธิ์อีกครั้ง' }));
  expect(await screen.findByRole('dialog', { name: 'เลือกช่องทางชำระเงิน' })).toBeTruthy();
});

it('releases the button when a free enrollment never answers', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ enrolled: false })).mockImplementationOnce(neverAnswers));
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={0} />);
  await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนเรียนฟรี' }));
  await waitMs(21_000);
  expect(screen.getByText('ไม่สามารถเชื่อมต่อได้ กรุณาลองใหม่')).toBeTruthy();
  expect(screen.queryByText('กำลังดำเนินการ…')).toBeNull();
});

it('offers another check, never the price, when the session itself could not be read', async () => {
  mocks.member = false;
  mocks.sessionFailed = true;
  rememberBuyIntent({ type: 'course', id: 'course-1' });
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup(); const changed = vi.fn();
  render(<EnrollButton courseId="course-1" courseSlug="typescript" price={2490} onEnrollmentChange={changed} />);

  expect(screen.getByText('ยังตรวจสอบสิทธิ์เรียนไม่ได้')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /ซื้อคอร์สนี้/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'ตรวจสอบสิทธิ์อีกครั้ง' }));

  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect(mocks.push).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
  // Unknown is not "not enrolled": the rest of the page keeps waiting, and the purchase stays remembered.
  expect(changed).not.toHaveBeenCalled();
  expect(takeBuyIntent({ type: 'course', id: 'course-1' })).toBe(true);
});
