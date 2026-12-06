import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import Stripe from 'stripe';
import { stripe } from '@/lib/commerce/stripe';
import { sendEnrollmentEmail, sendPaymentConfirmation } from '@/lib/notifications/email';
import { logError, logEvent } from '@/lib/error-handler';
import { runAfterResponse } from '@/lib/runtime/background-task';
import { fulfillStripeCheckoutSession } from '@/lib/commerce/payment-fulfillment';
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
    event = stripe.webhooks.constructEvent(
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
    runAfterResponse(async () => {
      const recipient = await loadPaymentRecipient(payment.userId);
      if (!recipient) return;
      const name = recipient.name || 'Customer';
      const [confirmationSent, enrollmentSent] = await Promise.all([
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
      if (confirmationSent === false || enrollmentSent === false) {
        logEvent('stripe.webhook.email_delivery_incomplete', 'warn');
      }
    }, 'stripe.webhook.email_failed');
  }

  logEvent(`stripe.webhook.fulfilled.${result.status}`);
  return NextResponse.json({ received: true });
}
