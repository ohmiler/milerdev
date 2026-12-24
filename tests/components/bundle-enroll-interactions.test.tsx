// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import BundleEnrollButton from '@/components/bundle/BundleEnrollButton';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { rememberBuyIntent, takeBuyIntent } from '@/components/checkout/buy-intent';
import { neverAnswers, waitMs } from '../fixtures/silent-server';

const mocks = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), update: vi.fn(), member: true, status: undefined as 'loading' | 'authenticated' | 'unauthenticated' | 'error' | undefined }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: mocks.member ? { user: { id: 'member-1' } } : null, status: mocks.status, update: mocks.update }) }));
vi.mock('@/components/analytics/analytics-client', () => ({ trackClientAnalyticsEvent: vi.fn() }));
const facts = (price = 2490) => deriveBundleDecisionFacts({ slug: 'full-stack', price, courses: [{ id: 'course-1', title: 'TypeScript', slug: 'typescript', orderIndex: 0, regularPrice: 3500, lessonCount: 1 }] }, { now: new Date() });
const response = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
beforeEach(() => { vi.clearAllMocks(); mocks.member = true; mocks.status = undefined; window.localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('preserves the exact Bundle destination when a visitor starts checkout', async () => {
  mocks.member = false;
  const user = userEvent.setup();
  render(<BundleEnrollButton bundleId="bundle-1" bundleSlug="full-stack" decisionFacts={facts()} />);
  await user.click(screen.getByRole('button', { name: /ซื้อชุดคอร์ส/ }));
  expect(mocks.push).toHaveBeenCalledWith('/login?callbackUrl=/bundles/full-stack');
  // The Bundle page opens checkout for this buyer once they are back signed in.
  expect(takeBuyIntent({ type: 'bundle', id: 'bundle-1' })).toBe(true);
});

it('opens the Bundle order review without a second press when a buyer returns signed in', async () => {
  rememberBuyIntent({ type: 'bundle', id: 'bundle-1' });
  const fetchMock = vi.fn().mockResolvedValue(response({ review: {
    target: { type: 'bundle', id: 'bundle-1', title: 'Bundle จาก server', href: '/bundles/full-stack' },
    price: { amountDue: '2490.00', currency: 'THB' },
    comparison: null, access: { ownedCount: 0, totalCount: 1, description: 'ยืนยันแล้วจึงมีสิทธิ์เรียน' }, action: 'pay',
  } }));
  vi.stubGlobal('fetch', fetchMock);
  render(<BundleEnrollButton bundleId="bundle-1" bundleSlug="full-stack" decisionFacts={facts()} />);
  expect(await screen.findByText('Bundle จาก server')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith('/api/checkout/review', expect.objectContaining({ body: JSON.stringify({ bundleId: 'bundle-1' }) }));
  expect(takeBuyIntent({ type: 'bundle', id: 'bundle-1' })).toBe(false);
});

it('does not open checkout for a free Bundle, and forgets the intent', async () => {
  rememberBuyIntent({ type: 'bundle', id: 'bundle-1' });
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  render(<BundleEnrollButton bundleId="bundle-1" bundleSlug="full-stack" decisionFacts={facts(0)} />);
  await waitFor(() => expect(window.localStorage.length).toBe(0));
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('grants the Bundle learning action after explicit server-confirmed free enrollment', async () => {
  const fetchMock = vi.fn().mockResolvedValue(response({ success: true, totalEnrolled: 1 }));
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<BundleEnrollButton bundleId="bundle-1" bundleSlug="full-stack" decisionFacts={facts(0)} />);
  await user.click(screen.getByRole('button', { name: 'ลงทะเบียนชุดคอร์สฟรี' }));
  expect(await screen.findByRole('link', { name: 'ไปการเรียนของฉัน' })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith('/api/bundles/enroll', expect.objectContaining({ body: JSON.stringify({ bundleId: 'bundle-1' }) }));
  expect(mocks.refresh).toHaveBeenCalled();
});

it('reviews the server-derived Bundle comparison before choosing a payment method', async () => {
  const fetchMock = vi.fn().mockResolvedValue(response({ review: {
    target: { type: 'bundle', id: 'bundle-1', title: 'Bundle จาก server', href: '/bundles/full-stack' },
    price: { amountDue: '2490.00', currency: 'THB' },
    comparison: { separate: '3500.00', label: 'ประหยัด ฿1,010 (29%)' },
    access: { ownedCount: 0, totalCount: 1, description: 'ยืนยันแล้วจึงมีสิทธิ์เรียน' }, action: 'pay',
  } }));
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<BundleEnrollButton bundleId="bundle-1" bundleSlug="full-stack" decisionFacts={facts()} />);
  await user.click(screen.getByRole('button', { name: /ซื้อชุดคอร์ส/ }));
  expect(await screen.findByText('Bundle จาก server')).toBeTruthy();
  expect(screen.getByText('฿3,500.00')).toBeTruthy();
  expect(screen.getByText('ประหยัด ฿1,010 (29%)')).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'มีโค้ดส่วนลด?' })).toBeNull();
});

it('waits while session status is loading instead of redirecting a signed-in buyer to login', async () => {
  mocks.member = false;
  mocks.status = 'loading';
  const user = userEvent.setup();
  render(<BundleEnrollButton bundleId="bundle-1" bundleSlug="full-stack" decisionFacts={facts()} />);
  const button = screen.getByRole('button', { name: 'กำลังตรวจสอบ…' }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  await user.click(button);
  expect(mocks.push).not.toHaveBeenCalled();
});

it('releases the button when a free Bundle enrollment never answers', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(neverAnswers));
  render(<BundleEnrollButton bundleId="bundle-1" bundleSlug="full-stack" decisionFacts={facts(0)} />);
  await user.click(screen.getByRole('button', { name: 'ลงทะเบียนชุดคอร์สฟรี' }));
  await waitMs(21_000);
  expect(screen.getByText('ไม่สามารถเชื่อมต่อได้ กรุณาลองใหม่')).toBeTruthy();
  expect(screen.queryByText('กำลังดำเนินการ…')).toBeNull();
});

it('offers another check instead of a purchase when the session could not be read', async () => {
  mocks.member = false;
  mocks.status = 'error';
  const user = userEvent.setup();
  render(<BundleEnrollButton bundleId="bundle-1" bundleSlug="full-stack" decisionFacts={facts()} />);

  expect(screen.getByText('ยังตรวจสอบสิทธิ์เรียนไม่ได้')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /ซื้อชุดคอร์ส/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'ตรวจสอบสิทธิ์อีกครั้ง' }));

  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect(mocks.push).not.toHaveBeenCalled();
});
