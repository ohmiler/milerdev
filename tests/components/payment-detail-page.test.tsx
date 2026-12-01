import { beforeEach, expect, it, vi } from 'vitest';
import PaymentDetailPage from '@/app/dashboard/payments/[paymentId]/page';
import { paymentRecord } from '../fixtures/payment-record';

const mocks = vi.hoisted(() => ({ member: vi.fn(), load: vi.fn(), start: vi.fn() }));
vi.mock('@/lib/auth/member-access', () => ({ requireMember: mocks.member }));
vi.mock('@/lib/commerce/payment-records', () => ({ loadPaymentRecord: mocks.load }));
vi.mock('@/lib/commerce/payment-return', () => ({ loadLearningStart: mocks.start }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found'); } }));
beforeEach(() => { vi.resetAllMocks(); mocks.member.mockResolvedValue({ id: 'member-1' }); });

// A PromptPay buyer is sent to this receipt once the slip is accepted (CheckoutDialog).
it.each([
  ['paid with access ready', 'completed', 1, true],
  ['paid while access is pending', 'completed', 0, false],
  ['still verifying', 'verifying', 0, false],
  ['waiting for a slip', 'pending', 0, false],
] as const)('offers the learning start only when %s', async (_case, status, enrolled, offered) => {
  const start = { href: '/courses/thai/learn', label: 'เริ่มเรียนบทแรก' };
  mocks.load.mockResolvedValue(paymentRecord({ method: 'promptpay', status }, enrolled));
  mocks.start.mockResolvedValue(start);
  const element = await PaymentDetailPage({ params: Promise.resolve({ paymentId: 'attempt-1' }) });
  expect(mocks.load).toHaveBeenCalledWith('member-1', 'attempt-1');
  expect(element.props.start).toEqual(offered ? start : null);
  expect(mocks.start).toHaveBeenCalledTimes(offered ? 1 : 0);
});

it('shows nothing for a payment that is not the member’s own', async () => {
  mocks.load.mockResolvedValue(null);
  await expect(PaymentDetailPage({ params: Promise.resolve({ paymentId: 'attempt-1' }) })).rejects.toThrow('not found');
  expect(mocks.start).not.toHaveBeenCalled();
});
