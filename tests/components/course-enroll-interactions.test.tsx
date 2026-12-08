// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import EnrollButton from '@/components/course/EnrollButton';
import { rememberBuyIntent, takeBuyIntent } from '@/components/checkout/buy-intent';

const mocks = vi.hoisted(() => ({ push: vi.fn(), member: true }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: mocks.member ? { user: { id: 'member-1' } } : null, status: mocks.member ? 'authenticated' : 'unauthenticated' }) }));
vi.mock('@/components/analytics/analytics-client', () => ({ trackClientAnalyticsEvent: vi.fn() }));
const response = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;
beforeEach(() => { vi.clearAllMocks(); mocks.member = true; window.localStorage.clear(); });
const courseReview = { review: {
  target: { type: 'course', id: 'course-1', title: 'คอร์สจาก server', href: '/courses/typescript' },
  price: { amountDue: '990.25', currency: 'THB' },
  comparison: null, access: { ownedCount: 0, totalCount: 1, description: 'ยืนยันแล้วจึงมีสิทธิ์เรียน' }, action: 'pay',
} };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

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
  expect(fetchMock).toHaveBeenLastCalledWith('/api/enrollments', expect.objectContaining({ body: JSON.stringify({ courseId: 'course-1' }) }));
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
