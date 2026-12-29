import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type StripeNamespace from 'stripe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The other webhook tests mock the signature check. This file runs the real one against both builds
// of the Stripe SDK: Node picks one, Cloudflare Workers picks the other, and only the Workers build
// refuses the synchronous check. A mock hid that, so every live event was answered with 400.
const WEBHOOK_SECRET = 'whsec_synthetic_test_only';

const mocks = vi.hoisted(() => ({
  requestHeaders: new Headers(),
  stripe: { current: null as unknown as { webhooks: unknown } },
  fulfillStripeCheckoutSession: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: vi.fn(async () => mocks.requestHeaders) }));

vi.mock('@/lib/commerce/stripe', () => ({
  stripe: {
    get webhooks() {
      return mocks.stripe.current.webhooks;
    },
  },
}));

vi.mock('@/lib/commerce/payment-fulfillment', () => ({
  fulfillStripeCheckoutSession: mocks.fulfillStripeCheckoutSession,
  expireStripeCheckoutSession: vi.fn(),
}));

vi.mock('@/lib/commerce/stripe-refund-handler', () => ({
  handleStripeChargeRefunded: vi.fn(),
  handleStripeChargeDisputeCreated: vi.fn(),
}));

vi.mock('@/lib/commerce/payment-recipient', () => ({ loadPaymentRecipient: vi.fn() }));

vi.mock('@/lib/notifications/email', () => ({
  sendEnrollmentEmail: vi.fn(),
  sendPaymentConfirmation: vi.fn(),
}));

vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError, logEvent: vi.fn() }));

import { POST } from '@/app/api/stripe/webhook/route';

async function loadStripe(build: 'node' | 'worker'): Promise<StripeNamespace> {
  const file = path.resolve('node_modules/stripe/esm', `stripe.esm.${build}.js`);
  const { default: Stripe } = await import(/* @vite-ignore */ pathToFileURL(file).href);
  return new Stripe('sk_test_synthetic');
}

const session = { id: 'cs_test_1', object: 'checkout.session', payment_status: 'paid' };

function completedEventPayload() {
  return JSON.stringify({
    id: 'evt_signed_1',
    object: 'event',
    type: 'checkout.session.completed',
    data: { object: session },
  });
}

async function sendSigned({ payload, signedPayload = payload, secret = WEBHOOK_SECRET, timestamp }: {
  payload: string;
  signedPayload?: string;
  secret?: string;
  timestamp?: number;
}) {
  const signer = await loadStripe('node');
  const signature = signer.webhooks.generateTestHeaderString({ payload: signedPayload, secret, timestamp });
  mocks.requestHeaders = new Headers({ 'stripe-signature': signature });
  return POST(new Request('http://localhost:3000/api/stripe/webhook', { method: 'POST', body: payload }));
}

describe.each(['node', 'worker'] as const)('Stripe webhook signature with the %s SDK build', (build) => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', WEBHOOK_SECRET);
    mocks.stripe.current = await loadStripe(build);
    mocks.fulfillStripeCheckoutSession.mockResolvedValue({ status: 'replayed' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts a correctly signed event and hands it to fulfillment', async () => {
    const res = await sendSigned({ payload: completedEventPayload() });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(mocks.fulfillStripeCheckoutSession).toHaveBeenCalledExactlyOnceWith({
      session,
      event: { id: 'evt_signed_1', type: 'checkout.session.completed' },
    });
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it.each([
    ['is signed with another secret', { secret: 'whsec_someone_else' }],
    ['was changed after signing', { signedPayload: '{"id":"evt_original"}' }],
    ['is older than the replay window', { timestamp: Math.floor(Date.now() / 1000) - 3600 }],
  ])('rejects an event that %s', async (_label, override) => {
    const res = await sendSigned({ payload: completedEventPayload(), ...override });

    expect(res.status).toBe(400);
    expect(mocks.fulfillStripeCheckoutSession).not.toHaveBeenCalled();
    expect(mocks.logError).toHaveBeenCalledWith(expect.any(Error), {
      action: 'stripe.webhook.signature_invalid',
    });
  });

  it('rejects an event without a signature', async () => {
    mocks.requestHeaders = new Headers();
    const res = await POST(new Request('http://localhost:3000/api/stripe/webhook', {
      method: 'POST',
      body: completedEventPayload(),
    }));

    expect(res.status).toBe(400);
    expect(mocks.fulfillStripeCheckoutSession).not.toHaveBeenCalled();
  });
});
