import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  fulfillStripeCheckoutSession: vi.fn(),
  handleStripeChargeRefunded: vi.fn(),
  handleStripeChargeDisputeCreated: vi.fn(),
  loadPaymentRecipient: vi.fn(),
  sendEnrollmentEmail: vi.fn(),
  sendPaymentConfirmation: vi.fn(),
  logError: vi.fn(),
  logEvent: vi.fn(),
}));

vi.mock('next/headers', () => ({
  headers: vi.fn().mockResolvedValue(new Map([['stripe-signature', 'sig_valid']])),
}));

vi.mock('@/lib/commerce/stripe', () => ({
  stripe: {
    webhooks: {
      constructEvent: mocks.constructEvent,
    },
  },
}));

vi.mock('@/lib/commerce/payment-fulfillment', () => ({
  fulfillStripeCheckoutSession: mocks.fulfillStripeCheckoutSession,
}));

vi.mock('@/lib/commerce/stripe-refund-handler', () => ({
  handleStripeChargeRefunded: mocks.handleStripeChargeRefunded,
  handleStripeChargeDisputeCreated: mocks.handleStripeChargeDisputeCreated,
}));

vi.mock('@/lib/commerce/payment-recipient', () => ({
  loadPaymentRecipient: mocks.loadPaymentRecipient,
}));

vi.mock('@/lib/notifications/email', () => ({
  sendEnrollmentEmail: mocks.sendEnrollmentEmail,
  sendPaymentConfirmation: mocks.sendPaymentConfirmation,
}));

vi.mock('@/lib/error-handler', () => ({
  logError: mocks.logError,
  logEvent: mocks.logEvent,
}));

import { POST } from '@/app/api/stripe/webhook/route';

function makeWebhookRequest(body = '{}') {
  return new Request('http://localhost:3000/api/stripe/webhook', {
    method: 'POST',
    body,
    headers: { 'stripe-signature': 'sig_valid' },
  });
}

describe('POST /api/stripe/webhook — refund & dispute routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 and logs signature_invalid when Stripe signature verification fails', async () => {
    mocks.constructEvent.mockImplementation(() => {
      throw new Error('Bad signature');
    });

    const res = await POST(makeWebhookRequest('tampered'));

    expect(res.status).toBe(400);
    expect(mocks.logError).toHaveBeenCalledWith(expect.any(Error), {
      action: 'stripe.webhook.signature_invalid',
    });
    expect(mocks.handleStripeChargeRefunded).not.toHaveBeenCalled();
    expect(mocks.handleStripeChargeDisputeCreated).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 'refunded', paymentId: 'pay-1', revokedCourseIds: ['c-1'] }, 'stripe.webhook.refund.processed', undefined],
    [{ status: 'replayed' }, 'stripe.webhook.refund.replayed', undefined],
    [{ status: 'ignored_partial_refund' }, 'stripe.webhook.refund.ignored_partial', undefined],
    [{ status: 'ignored_no_payment_intent' }, 'stripe.webhook.refund.ignored_no_payment_intent', 'warn'],
    [{ status: 'payment_not_found' }, 'stripe.webhook.refund.payment_not_found', 'warn'],
    [{ status: 'already_handled' }, 'stripe.webhook.refund.already_handled', undefined],
  ] as const)('handles charge.refunded outcome %o with 200 and expected logEvent', async (handlerResult, expectedEvent, expectedLevel) => {
    const charge = { id: 'ch_1', amount: 99_000, amount_refunded: 99_000, refunded: true, payment_intent: 'pi_1' };
    mocks.constructEvent.mockReturnValue({
      id: 'evt_refund_1',
      type: 'charge.refunded',
      data: { object: charge },
    });
    mocks.handleStripeChargeRefunded.mockResolvedValue(handlerResult);

    const res = await POST(makeWebhookRequest());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(mocks.handleStripeChargeRefunded).toHaveBeenCalledWith({
      charge,
      event: { id: 'evt_refund_1', type: 'charge.refunded' },
    });
    if (expectedLevel) {
      expect(mocks.logEvent).toHaveBeenCalledWith(expectedEvent, expectedLevel);
    } else {
      expect(mocks.logEvent).toHaveBeenCalledWith(expectedEvent);
    }
    expect(mocks.fulfillStripeCheckoutSession).not.toHaveBeenCalled();
  });

  it('returns 500 and logs stripe.webhook.refund_failed when refund handler throws', async () => {
    mocks.constructEvent.mockReturnValue({
      id: 'evt_refund_err',
      type: 'charge.refunded',
      data: { object: { id: 'ch_1', payment_intent: 'pi_1' } },
    });
    mocks.handleStripeChargeRefunded.mockRejectedValue(new Error('ER_LOCK_DEADLOCK'));

    const res = await POST(makeWebhookRequest());

    expect(res.status).toBe(500);
    expect(mocks.logError).toHaveBeenCalledWith(expect.any(Error), {
      action: 'stripe.webhook.refund_failed',
    });
  });

  it.each([
    [{ status: 'disputed', paymentId: 'pay-1', revokedCourseIds: ['c-1'] }, 'stripe.webhook.dispute.processed', 'warn'],
    [{ status: 'replayed' }, 'stripe.webhook.dispute.replayed', undefined],
    [{ status: 'ignored_no_payment_intent' }, 'stripe.webhook.dispute.ignored_no_payment_intent', 'warn'],
    [{ status: 'payment_not_found' }, 'stripe.webhook.dispute.payment_not_found', 'warn'],
    [{ status: 'already_handled' }, 'stripe.webhook.dispute.already_handled', undefined],
  ] as const)('handles charge.dispute.created outcome %o with 200 and expected logEvent', async (handlerResult, expectedEvent, expectedLevel) => {
    const dispute = { id: 'dp_1', payment_intent: 'pi_1' };
    mocks.constructEvent.mockReturnValue({
      id: 'evt_dispute_1',
      type: 'charge.dispute.created',
      data: { object: dispute },
    });
    mocks.handleStripeChargeDisputeCreated.mockResolvedValue(handlerResult);

    const res = await POST(makeWebhookRequest());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(mocks.handleStripeChargeDisputeCreated).toHaveBeenCalledWith({
      dispute,
      event: { id: 'evt_dispute_1', type: 'charge.dispute.created' },
    });
    if (expectedLevel) {
      expect(mocks.logEvent).toHaveBeenCalledWith(expectedEvent, expectedLevel);
    } else {
      expect(mocks.logEvent).toHaveBeenCalledWith(expectedEvent);
    }
    expect(mocks.fulfillStripeCheckoutSession).not.toHaveBeenCalled();
  });

  it('returns 500 and logs stripe.webhook.dispute_failed when dispute handler throws', async () => {
    mocks.constructEvent.mockReturnValue({
      id: 'evt_dispute_err',
      type: 'charge.dispute.created',
      data: { object: { id: 'dp_1', payment_intent: 'pi_1' } },
    });
    mocks.handleStripeChargeDisputeCreated.mockRejectedValue(new Error('DB down'));

    const res = await POST(makeWebhookRequest());

    expect(res.status).toBe(500);
    expect(mocks.logError).toHaveBeenCalledWith(expect.any(Error), {
      action: 'stripe.webhook.dispute_failed',
    });
  });

  it('returns 200 without invoking handlers for unrelated Stripe events', async () => {
    mocks.constructEvent.mockReturnValue({
      id: 'evt_other',
      type: 'payment_intent.created',
      data: { object: {} },
    });

    const res = await POST(makeWebhookRequest());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(mocks.fulfillStripeCheckoutSession).not.toHaveBeenCalled();
    expect(mocks.handleStripeChargeRefunded).not.toHaveBeenCalled();
    expect(mocks.handleStripeChargeDisputeCreated).not.toHaveBeenCalled();
  });
});
