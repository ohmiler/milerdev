// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { BundleBuyButton, BundleOwnershipProvider, OwnedCourseBadge } from '@/components/bundle/BundleOwnership';
import { CHECKOUT_REQUEST_TIMEOUT_MS } from '@/components/checkout/checkout-contract';
import { rememberBuyIntent } from '@/components/checkout/buy-intent';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { neverAnswers, waitMs } from '../fixtures/silent-server';

const mocks = vi.hoisted(() => ({ memberId: 'member-1' as string | null, push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({
    data: mocks.memberId ? { user: { id: mocks.memberId } } : null,
    status: mocks.memberId ? 'authenticated' : 'unauthenticated',
    update: vi.fn(),
  }),
}));
vi.mock('@/components/analytics/analytics-client', () => ({ trackClientAnalyticsEvent: vi.fn() }));

const course = (id: string, title: string, orderIndex: number) => ({ id, title, slug: id, orderIndex, regularPrice: 2000, lessonCount: 3 });
const factsAt = (price: number) => deriveBundleDecisionFacts(
  { slug: 'full-stack', price, courses: [course('html', 'HTML', 0), course('js', 'JavaScript', 1)] },
  { now: new Date('2026-12-27T05:00:00Z') },
);
const COURSES = factsAt(2990).courses.map(({ id, title, slug }) => ({ id, title, slug }));

function Pack({ price = 2990 }: { price?: number }) {
  const facts = factsAt(price);
  return (
    <BundleOwnershipProvider bundleId="bundle-1" courses={COURSES} bundleFormatted={facts.price.bundleFormatted}>
      <p>HTML <OwnedCourseBadge courseId="html" /></p>
      <BundleBuyButton bundleId="bundle-1" bundleSlug="full-stack" price={facts.price} actions={facts.actions} />
    </BundleOwnershipProvider>
  );
}
const json = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as Response;
const buyButton = () => screen.queryByRole('button', { name: /ซื้อชุดคอร์ส/ });

beforeEach(() => { vi.clearAllMocks(); mocks.memberId = 'member-1'; window.localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('lets a visitor buy at once, without asking the server anything', () => {
  mocks.memberId = null;
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  render(<Pack />);

  expect(buyButton()).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('holds the buy button until it knows what the member owns', async () => {
  let answer!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; })));
  render(<Pack />);

  expect((screen.getByRole('button', { name: /กำลังตรวจสอบ/ }) as HTMLButtonElement).disabled).toBe(true);
  expect(buyButton()).toBeNull();

  answer(json({ ownedCourseIds: [] }));
  await waitFor(() => expect(buyButton()).toBeTruthy());
  expect(screen.queryByText('มีสิทธิ์เรียนแล้ว')).toBeNull();
});

it('tells a member who has some of the courses that the price stays the same', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ ownedCourseIds: ['html'] })));
  render(<Pack />);

  expect(await screen.findByText(/คุณมีสิทธิ์เรียนแล้ว 1 จาก 2 คอร์ส \(HTML\).*ยอดยังเป็น ฿2,990/)).toBeTruthy();
  expect(screen.getByText('มีสิทธิ์เรียนแล้ว')).toBeTruthy();
  expect(buyButton()).toBeTruthy();
});

it('sends a member who has every course to their learning instead of selling the bundle again', async () => {
  rememberBuyIntent({ type: 'bundle', id: 'bundle-1' });
  const fetchMock = vi.fn().mockResolvedValue(json({ ownedCourseIds: ['html', 'js'] }));
  vi.stubGlobal('fetch', fetchMock);
  render(<Pack />);

  expect((await screen.findByRole('link', { name: 'ไปการเรียนของฉัน' })).getAttribute('href')).toBe('/dashboard');
  expect(buyButton()).toBeNull();
  // The buyer pressed buy before signing in; owning everything cancels that instead of opening the order review.
  await waitFor(() => expect(window.localStorage.length).toBe(0));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('does not open the order review for a returning buyer before it knows what they own', async () => {
  rememberBuyIntent({ type: 'bundle', id: 'bundle-1' });
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(neverAnswers));
  render(<Pack />);
  await waitMs(1_000);

  expect(screen.queryByRole('dialog')).toBeNull();
  // Kept for when the answer arrives.
  expect(window.localStorage.length).toBe(1);
});

it('offers another try, not the price, when the check fails or never answers', async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(neverAnswers);
  vi.stubGlobal('fetch', fetchMock);
  render(<Pack />);
  await waitMs(CHECKOUT_REQUEST_TIMEOUT_MS + 100);

  expect(buyButton()).toBeNull();
  const retry = screen.getByRole('button', { name: 'ตรวจสอบสิทธิ์อีกครั้ง' });
  vi.useRealTimers();
  fetchMock.mockResolvedValue(json({ ownedCourseIds: [] }));
  await userEvent.setup().click(retry);

  await waitFor(() => expect(buyButton()).toBeTruthy());
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('never shows one member what another one owns', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(json({ ownedCourseIds: ['html', 'js'] }));
  vi.stubGlobal('fetch', fetchMock);
  const view = render(<Pack />);
  await screen.findByRole('link', { name: 'ไปการเรียนของฉัน' });

  fetchMock.mockImplementation(neverAnswers);
  mocks.memberId = 'member-2';
  view.rerender(<Pack />);

  expect(screen.queryByRole('link', { name: 'ไปการเรียนของฉัน' })).toBeNull();
  expect(screen.getByRole('button', { name: /กำลังตรวจสอบ/ })).toBeTruthy();
});

it('marks the courses as owned as soon as a free bundle is granted', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (
    url === '/api/bundles/enroll' ? json({ success: true, totalEnrolled: 2 }) : json({ ownedCourseIds: [] })
  )));
  render(<Pack price={0} />);
  await userEvent.setup().click(await screen.findByRole('button', { name: 'ลงทะเบียนชุดคอร์สฟรี' }));

  expect(await screen.findByText('มีสิทธิ์เรียนแล้ว')).toBeTruthy();
});
