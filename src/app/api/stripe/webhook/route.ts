import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import Stripe from 'stripe';
import { stripe } from '@/lib/commerce/stripe';
import { sendEnrollmentEmail, sendPaymentConfirmation } from '@/lib/notifications/email';
import { runInBackground } from '@/lib/runtime/background';
import { logError, logEvent } from '@/lib/error-handler';
import {
  expireStripeCheckoutSession,
  fulfillStripeCheckoutSession,
} from '@/lib/commerce/payment-fulfillment';
import { loadPaymentRecipient } from '@/lib/commerce/payment-recipient';
import {
  handleStripeChargeDisputeCreated,
  handleStripeChargeRefunded,
} from '@/lib/commerce/stripe-refund-handler';

export async function POST(request: Request) {
  const body = await request.text();
  const headersList = await headers();
  const signature = headersList.get('stripe-signature');

  let event: Stripe.Event;
  try {
    // Keep this async: on Workers the Stripe SDK can only check a signature with Web Crypto, and the
    // synchronous constructEvent throws there for every event, valid or not.
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature ?? '',
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), {
      action: 'stripe.webhook.signature_invalid',
    });
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  if (event.type === 'charge.refunded') {
    const charge = event.data.object as Stripe.Charge;
    try {
      const result = await handleStripeChargeRefunded({
        charge,
        event: { id: event.id, type: event.type },
      });
      switch (result.status) {
        case 'replayed':
          logEvent('stripe.webhook.refund.replayed');
          break;
        case 'ignored_partial_refund':
          logEvent('stripe.webhook.refund.ignored_partial');
          break;
        case 'ignored_no_payment_intent':
          logEvent('stripe.webhook.refund.ignored_no_payment_intent', 'warn');
          break;
        case 'payment_not_found':
          logEvent('stripe.webhook.refund.payment_not_found', 'warn');
          break;
        case 'retryable_unfulfilled':
          logEvent('stripe.webhook.refund.retryable_unfulfilled', 'warn');
          return NextResponse.json(
            { error: 'Payment fulfillment is not ready for refund' },
            { status: 500 },
          );
        case 'already_handled':
          logEvent('stripe.webhook.refund.already_handled');
          break;
        case 'refunded':
          logEvent('stripe.webhook.refund.processed');
          break;
      }
      return NextResponse.json({ received: true });
    } catch (error) {
      logError(error instanceof Error ? error : new Error(String(error)), {
        action: 'stripe.webhook.refund_failed',
      });
      return NextResponse.json(
        { error: 'Failed to process payment refund' },
        { status: 500 },
      );
    }
  }

  if (event.type === 'charge.dispute.created') {
    const dispute = event.data.object as Stripe.Dispute;
    try {
      const result = await handleStripeChargeDisputeCreated({
        dispute,
        event: { id: event.id, type: event.type },
      });
      switch (result.status) {
        case 'replayed':
          logEvent('stripe.webhook.dispute.replayed');
          break;
        case 'ignored_no_payment_intent':
          logEvent('stripe.webhook.dispute.ignored_no_payment_intent', 'warn');
          break;
        case 'payment_not_found':
          logEvent('stripe.webhook.dispute.payment_not_found', 'warn');
          break;
        case 'retryable_unfulfilled':
          logEvent('stripe.webhook.dispute.retryable_unfulfilled', 'warn');
          return NextResponse.json(
            { error: 'Payment fulfillment is not ready for dispute' },
            { status: 500 },
          );
        case 'already_handled':
          logEvent('stripe.webhook.dispute.already_handled');
          break;
        case 'disputed':
          logEvent('stripe.webhook.dispute.processed', 'warn');
          break;
      }
      return NextResponse.json({ received: true });
    } catch (error) {
      logError(error instanceof Error ? error : new Error(String(error)), {
        action: 'stripe.webhook.dispute_failed',
      });
      return NextResponse.json(
        { error: 'Failed to process payment dispute' },
        { status: 500 },
      );
    }
  }

  if (event.type === 'checkout.session.expired') {
    const expiredSession = event.data.object as Stripe.Checkout.Session;
    try {
      const result = await expireStripeCheckoutSession({
        session: expiredSession,
        event: { id: event.id, type: event.type },
      });
      switch (result.status) {
        case 'replayed':
          logEvent('stripe.webhook.expired.replayed');
          break;
        case 'ignored_no_payment_id':
          logEvent('stripe.webhook.expired.ignored_no_payment_id');
          break;
        case 'payment_not_found':
          logEvent('stripe.webhook.expired.payment_not_found', 'warn');
          break;
        case 'already_handled':
          logEvent('stripe.webhook.expired.already_handled');
          break;
        case 'expired':
          logEvent('stripe.webhook.expired.processed');
          break;
      }
      return NextResponse.json({ received: true });
    } catch (error) {
      logError(error instanceof Error ? error : new Error(String(error)), {
        action: 'stripe.webhook.expired_failed',
      });
      return NextResponse.json(
        { error: 'Failed to process checkout session expiry' },
        { status: 500 },
      );
    }
  }

  if (event.type !== 'checkout.session.completed') {
    return NextResponse.json({ received: true });
  }

  const checkoutSession = event.data.object as Stripe.Checkout.Session;
  let result;
  try {
    result = await fulfillStripeCheckoutSession({
      session: checkoutSession,
      event: { id: event.id, type: event.type },
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), {
      action: 'stripe.webhook.fulfillment_failed',
    });
    return NextResponse.json(
      { error: 'Failed to process payment fulfillment' },
      { status: 500 },
    );
  }

  if (result.status === 'replayed') {
    logEvent('stripe.webhook.replayed');
    return NextResponse.json({ received: true });
  }

  if (result.status === 'rejected') {
    logEvent(`stripe.webhook.rejected.${result.code}`, 'warn');
    const shouldRetry = result.retryable && result.code !== 'SESSION_NOT_PAID';
    return shouldRetry
      ? NextResponse.json({ error: 'Payment fulfillment is not ready' }, { status: 500 })
      : NextResponse.json({ received: true });
  }

  const details = result.emailDetails;
  if (details) {
    const courseName = details.courseCount === undefined
      ? details.title
      : `${details.title} (ชุดคอร์ส)`;
    const enrollmentName = details.courseCount === undefined
      ? details.title
      : `${details.title} (${details.courseCount} courses)`;
    const payment = result.payment;

    // Emails go to the account that owns the payment, never to customer_details: the payer types
    // that email and name at Checkout, so it could be anyone's address and any text.
    runInBackground(loadPaymentRecipient(payment.userId).then((recipient) => {
      if (!recipient) return;
      const name = recipient.name || 'Customer';
      return Promise.all([
        sendPaymentConfirmation({
          email: recipient.email,
          name,
          courseName,
          amount: Number(payment.amount),
          paymentId: payment.id,
        }),
        sendEnrollmentEmail({
          email: recipient.email,
          name,
          courseName: enrollmentName,
          courseSlug: details.firstCourseSlug,
        }),
      ]);
    }).catch((error) => logError(
      error instanceof Error ? error : new Error(String(error)),
      { action: 'stripe.webhook.email_failed' },
    )));
  }

  logEvent(`stripe.webhook.fulfilled.${result.status}`);
  return NextResponse.json({ received: true });
}
