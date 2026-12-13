import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLearningStart, loadPaymentReturn } from '@/lib/commerce/payment-return';
import { paymentRecord } from '../../fixtures/payment-record';

const mocks = vi.hoisted(() => ({
  product: vi.fn(),
  retrieve: vi.fn(),
  fulfill: vi.fn(),
  record: vi.fn(),
  select: vi.fn(),
  rateLimit: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db: { query: { courses: { findFirst: mocks.product }, bundles: { findFirst: mocks.product } }, select: mocks.select } }));
vi.mock('@/lib/auth/rate-limit', () => ({ consumeAuthRateLimit: mocks.rateLimit }));
vi.mock('@/lib/commerce/stripe', () => ({ stripe: { checkout: { sessions: { retrieve: mocks.retrieve } } } }));
vi.mock('@/lib/commerce/payment-fulfillment', () => ({ fulfillStripeCheckoutSession: mocks.fulfill }));
vi.mock('@/lib/commerce/payment-records', () => ({ loadPaymentRecord: mocks.record }));
const session = { id: 'cs_test_return', payment_status: 'paid', metadata: { paymentId: 'attempt-1', userId: 'member-1', type: 'course', courseId: 'course-1' } };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.product.mockResolvedValue({ id: 'course-1', title: 'ชื่อปัจจุบัน', slug: 'thai' });
  mocks.retrieve.mockResolvedValue(session);
  mocks.record.mockResolvedValue(paymentRecord({ status: 'completed' }, 1));
  mocks.fulfill.mockResolvedValue({ status: 'already_fulfilled' });
  mocks.rateLimit.mockResolvedValue({ success: true, remaining: 19, resetTime: Date.now() + 60_000 });
});

describe('learning start after a confirmed purchase', () => {
  it('opens the learn route of the purchased course', async () => {
    await expect(loadLearningStart({ type: 'course', id: 'course-1', href: '/courses/thai' })).resolves.toEqual({ href: '/courses/thai/learn', label: 'เริ่มเรียนบทแรก' });
    // A record whose course is gone falls back to the payments page; it must not become a learn link.
    await expect(loadLearningStart({ type: 'course', id: 'course-1', href: '/dashboard/payments' })).resolves.toBeNull();
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it('starts a Bundle with its first published course, or offers nothing', async () => {
    const limit = vi.fn().mockResolvedValue([{ slug: 'first-course' }]);
    const query: Record<string, unknown> = { limit };
    for (const method of ['from', 'innerJoin', 'where', 'orderBy']) query[method] = () => query;
    mocks.select.mockReturnValue(query);
    await expect(loadLearningStart({ type: 'bundle', id: 'bundle-1', href: '/bundles/set' })).resolves.toEqual({ href: '/courses/first-course/learn', label: 'เริ่มเรียนคอร์สแรก' });
    expect(limit).toHaveBeenCalledWith(1);
    limit.mockResolvedValue([]);
    await expect(loadLearningStart({ type: 'bundle', id: 'bundle-1', href: '/bundles/set' })).resolves.toBeNull();
  });
});

describe.each(['course', 'bundle'] as const)('%s exact Stripe return', (type) => {
  function configure() {
    const id = type === 'course' ? 'course-1' : 'bundle-1';
    mocks.product.mockResolvedValue({ id, title: 'ชื่อใหม่', slug: 'thai' });
    mocks.retrieve.mockResolvedValue({ ...session, metadata: { paymentId: 'attempt-1', userId: 'member-1', type, ...(type === 'course' ? { courseId: id } : { bundleId: id }) } });
    const record = paymentRecord({ status: 'completed', ...(type === 'bundle' ? { courseId: null, bundleId: id } : {}) }, type === 'bundle' ? 2 : 1);
    mocks.record.mockResolvedValue(record);
    return record;
  }
  it('replays strict fulfillment even when already enrolled and re-reads the exact snapshot', async () => {
    const record = configure();
    const result = await loadPaymentReturn('member-1', type, 'thai', 'cs_test_return');
    expect(result).toEqual(record);
    expect(mocks.fulfill).toHaveBeenCalledWith({ session: expect.any(Object), expected: { userId: 'member-1', type, itemId: record.presentation.target.id } });
    expect(mocks.record.mock.calls).toEqual([['member-1', 'attempt-1'], ['member-1', 'attempt-1']]);
  });
  it('shows unconfirmed without a session, never another latest attempt or catalog price', async () => {
    configure();
    const result = await loadPaymentReturn('member-1', type, 'thai');
    expect(result?.presentation).toMatchObject({ quote: null, attempt: null, payment: { state: 'unconfirmed' } });
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it('fails closed on provider failure or rejected amount/ownership validation', async () => {
    configure(); mocks.retrieve.mockRejectedValueOnce(new Error('provider unavailable'));
    expect((await loadPaymentReturn('member-1', type, 'thai', 'cs_test_return'))?.presentation.payment.state).toBe('unconfirmed');
    configure(); mocks.fulfill.mockResolvedValue({ status: 'rejected', code: 'PAYMENT_AMOUNT_MISMATCH' });
    expect((await loadPaymentReturn('member-1', type, 'thai', 'cs_test_return'))?.presentation.quote).toBeNull();
  });
});
it.each([{ userId: 'other' }, { courseId: 'other' }, { type: 'bundle' }])('rejects mismatched Stripe identity %j before private reads or fulfillment', async (metadata) => {
  mocks.retrieve.mockResolvedValue({ ...session, metadata: { ...session.metadata, ...metadata } });
  expect((await loadPaymentReturn('member-1', 'course', 'thai', 'cs_test_return'))?.presentation.payment.state).toBe('unconfirmed');
  expect(mocks.record).not.toHaveBeenCalled();
  expect(mocks.fulfill).not.toHaveBeenCalled();
});
it('does not fulfill an unpaid return and reflects completed access pending independently', async () => {
  mocks.retrieve.mockResolvedValue({ ...session, payment_status: 'unpaid' });
  mocks.record.mockResolvedValue(paymentRecord({ status: 'completed' }));
  expect((await loadPaymentReturn('member-1', 'course', 'thai', 'cs_test_return'))?.presentation.payment.state).toBe('completed-access-pending');
  expect(mocks.fulfill).not.toHaveBeenCalled();
});
it('does not use a PromptPay attempt referenced by Stripe metadata', async () => {
  mocks.record.mockResolvedValue(paymentRecord({ method: 'promptpay' }));
  expect((await loadPaymentReturn('member-1', 'course', 'thai', 'cs_test_return'))?.presentation.payment.state).toBe('unconfirmed');
  expect(mocks.fulfill).not.toHaveBeenCalled();
});

it.each(['failed', 'refunded'] as const)('keeps the exact local %s state and never retries fulfillment', async (status) => {
  const record = paymentRecord({ status });
  mocks.record.mockResolvedValue(record);
  expect(await loadPaymentReturn('member-1', 'course', 'thai', 'cs_test_return')).toEqual(record);
  expect(mocks.fulfill).not.toHaveBeenCalled();
});

it('returns unconfirmed without calling Stripe when rate-limited', async () => {
  mocks.rateLimit.mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60_000 });
  const result = await loadPaymentReturn('member-1', 'course', 'thai', 'cs_test_return');
  expect(result?.presentation.payment.state).toBe('unconfirmed');
  expect(mocks.retrieve).not.toHaveBeenCalled();
});
