import 'server-only';

import Stripe from 'stripe';
import { and, asc, eq, isNull, or } from 'drizzle-orm';
import { db } from '@/lib/db';
import { activePaymentColumns, type ActivePayment } from '@/lib/db/projections';
import {
  auditLogs,
  enrollments,
  payments,
  stripeEvents,
  users,
} from '@/lib/db/schema';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import {
  collectPaymentCourseIds,
  hasOtherCompletedEntitlement,
} from '@/lib/commerce/refund-entitlements';

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface StripeEventIdentity {
  id: string;
  type: string;
}

export type StripeRefundResult =
  | { status: 'ignored_partial_refund' }
  | { status: 'ignored_no_payment_intent' }
  | { status: 'payment_not_found' }
  | { status: 'retryable_unfulfilled'; paymentId: string }
  | { status: 'replayed' }
  | { status: 'already_handled' }
  | { status: 'refunded'; paymentId: string; revokedCourseIds: string[] };

export type StripeDisputeResult =
  | { status: 'ignored_no_payment_intent' }
  | { status: 'payment_not_found' }
  | { status: 'retryable_unfulfilled'; paymentId: string }
  | { status: 'replayed' }
  | { status: 'already_handled' }
  | { status: 'disputed'; paymentId: string; revokedCourseIds: string[] };

function getAffectedRows(result: unknown): number | null {
  const candidate = Array.isArray(result) ? result[0] : result;
  if (!candidate || typeof candidate !== 'object' || !('affectedRows' in candidate)) {
    return null;
  }
  const affectedRows = Number((candidate as { affectedRows: unknown }).affectedRows);
  return Number.isFinite(affectedRows) ? affectedRows : null;
}

function extractPaymentIntentId(
  paymentIntent: string | Stripe.PaymentIntent | null | undefined,
): string | null {
  if (typeof paymentIntent === 'string') {
    const trimmed = paymentIntent.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (paymentIntent && typeof paymentIntent === 'object' && typeof paymentIntent.id === 'string') {
    const trimmed = paymentIntent.id.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

function isFullRefundCharge(charge: Stripe.Charge): boolean {
  return (
    charge.refunded === true
    && typeof charge.amount === 'number'
    && typeof charge.amount_refunded === 'number'
    && Number.isFinite(charge.amount)
    && Number.isFinite(charge.amount_refunded)
    && charge.amount > 0
    && charge.amount_refunded >= charge.amount
  );
}

function extractMetadataPaymentId(
  ...sources: Array<Stripe.Metadata | null | undefined>
): string | null {
  for (const metadata of sources) {
    const raw = metadata?.paymentId;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed.length > 0 && trimmed.length <= 36) return trimmed;
    }
  }
  return null;
}

function extractPaymentIntentMetadata(
  paymentIntent: string | Stripe.PaymentIntent | null | undefined,
): Stripe.Metadata | null | undefined {
  return paymentIntent && typeof paymentIntent === 'object' ? paymentIntent.metadata : undefined;
}

function extractChargeMetadata(
  charge: string | Stripe.Charge | null | undefined,
): Stripe.Metadata | null | undefined {
  return charge && typeof charge === 'object' ? charge.metadata : undefined;
}

/**
 * Non-locking pre-lookup outside the transaction so we never run an unindexed
 * `FOR UPDATE` scan on `payments.stripe_payment_id` and never open an InnoDB
 * `REPEATABLE READ` snapshot before the row locks are acquired.
 * Falls back to `metadata.paymentId` so out-of-order refund/dispute webhooks
 * arriving before `checkout.session.completed` can still find the local attempt
 * and trigger a Stripe retry instead of silently returning 200.
 */
async function findStripePaymentCandidate(
  paymentIntentId: string,
  metadataPaymentId: string | null,
): Promise<{ id: string; userId: string | null; matchedBy: 'intent' | 'metadata' } | null> {
  const [byIntent] = await db
    .select({ id: payments.id, userId: payments.userId })
    .from(payments)
    .where(and(eq(payments.stripePaymentId, paymentIntentId), eq(payments.method, 'stripe')))
    .limit(1);
  if (byIntent) return { ...byIntent, matchedBy: 'intent' };

  if (!metadataPaymentId) return null;

  const [byMetadata] = await db
    .select({ id: payments.id, userId: payments.userId })
    .from(payments)
    .where(and(eq(payments.id, metadataPaymentId), eq(payments.method, 'stripe')))
    .limit(1);
  return byMetadata ? { ...byMetadata, matchedBy: 'metadata' } : null;
}

/**
 * Acquires locks in a strict deadlock-free total order:
 * 1. Parent `users` row (when `userId` is non-null), serializing concurrent refunds/disputes
 *    for the same user with zero AB-BA deadlocks across payments.
 * 2. Target payment + all peer completed payments in one deterministic PK-ordered query
 *    (`ORDER BY id ASC FOR UPDATE`), or strict PK lock when `userId` is null.
 */
async function lockTargetPaymentAndPeers(
  tx: DatabaseTransaction,
  candidate: { id: string; userId: string | null; matchedBy: 'intent' | 'metadata' },
  paymentIntentId: string,
): Promise<ActivePayment | null> {
  let payment: ActivePayment | undefined;

  if (candidate.userId) {
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, candidate.userId))
      .limit(1)
      .for('update');

    const lockedPayments = await tx
      .select(activePaymentColumns)
      .from(payments)
      .where(and(
        eq(payments.userId, candidate.userId),
        or(eq(payments.status, 'completed'), eq(payments.id, candidate.id)),
      ))
      .orderBy(asc(payments.id))
      .for('update');

    payment = lockedPayments.find((row) => row.id === candidate.id);
  }

  if (!payment) {
    // Deleted user (userId is null) or user was deleted between pre-lookup and lock.
    const [byId] = await tx
      .select(activePaymentColumns)
      .from(payments)
      .where(eq(payments.id, candidate.id))
      .limit(1)
      .for('update');
    payment = byId;
  }

  if (!payment || payment.method !== 'stripe') {
    return null;
  }

  const intentMatches = payment.stripePaymentId === paymentIntentId;
  const unlinkedMetadataMatch =
    candidate.matchedBy === 'metadata'
    && payment.id === candidate.id
    && payment.stripePaymentId === null;

  if (!intentMatches && !unlinkedMetadataMatch) {
    return null;
  }

  return payment;
}

async function revokeUnbackedEnrollments(
  tx: DatabaseTransaction,
  payment: ActivePayment,
  mode: 'delete' | 'revoke',
): Promise<string[]> {
  if (!payment.userId) return [];

  const courseIdsToCheck = await collectPaymentCourseIds(tx, payment);
  const revokedCourseIds: string[] = [];
  const revokedAt = new Date();

  for (const courseId of courseIdsToCheck) {
    const hasOther = await hasOtherCompletedEntitlement(tx, {
      userId: payment.userId,
      courseId,
      excludingPaymentId: payment.id,
    });
    if (hasOther) continue;

    if (mode === 'delete') {
      // A revoked row stays: deleting it would let another grant path insert a fresh one.
      const deleteResult = await tx.delete(enrollments).where(and(
        eq(enrollments.userId, payment.userId),
        eq(enrollments.courseId, courseId),
        isNull(enrollments.revokedAt),
      ));
      const affected = getAffectedRows(deleteResult);
      if (affected === null || affected > 0) {
        revokedCourseIds.push(courseId);
      }
    } else {
      // Keep the row and mark revokedAt so re-enrollment stays blocked until an admin restores it.
      const updateResult = await tx
        .update(enrollments)
        .set({ revokedAt })
        .where(and(
          eq(enrollments.userId, payment.userId),
          eq(enrollments.courseId, courseId),
          isNull(enrollments.revokedAt),
        ));
      const affected = getAffectedRows(updateResult);
      if (affected === null || affected > 0) {
        revokedCourseIds.push(courseId);
      }
    }
  }

  return revokedCourseIds;
}

/**
 * Handles a verified Stripe `charge.refunded` webhook event.
 * Partial refunds are ignored; full refunds transition the local payment to `refunded`
 * and delete non-revoked enrollments not backed by another completed payment.
 */
export async function handleStripeChargeRefunded({
  charge,
  event,
}: {
  charge: Stripe.Charge;
  event: StripeEventIdentity;
}): Promise<StripeRefundResult> {
  if (!isFullRefundCharge(charge)) {
    return { status: 'ignored_partial_refund' };
  }

  const paymentIntentId = extractPaymentIntentId(charge.payment_intent);
  if (!paymentIntentId) {
    return { status: 'ignored_no_payment_intent' };
  }

  if (!event.id || !event.type) {
    throw new Error('Invalid Stripe event identity');
  }

  const metadataPaymentId = extractMetadataPaymentId(
    charge.metadata,
    extractPaymentIntentMetadata(charge.payment_intent),
  );
  const candidate = await findStripePaymentCandidate(paymentIntentId, metadataPaymentId);
  if (!candidate) {
    return { status: 'payment_not_found' };
  }

  let eventRecorded = false;
  try {
    return await db.transaction(async (tx) => {
      const payment = await lockTargetPaymentAndPeers(tx, candidate, paymentIntentId);
      if (!payment) {
        return { status: 'payment_not_found' as const };
      }

      // Out-of-order delivery: refund arrived before checkout.session.completed fulfilled the
      // local pending attempt. Do not consume stripeEvents so Stripe's retry processes cleanly.
      if (payment.status === 'pending') {
        return { status: 'retryable_unfulfilled' as const, paymentId: payment.id };
      }

      await tx.insert(stripeEvents).values({
        id: event.id,
        type: event.type,
        paymentId: payment.id,
        processedAt: new Date(),
      });
      eventRecorded = true;

      if (payment.status !== 'completed') {
        return { status: 'already_handled' as const };
      }

      const updateResult = await tx
        .update(payments)
        .set({ status: 'refunded' })
        .where(and(eq(payments.id, payment.id), eq(payments.status, 'completed')));
      if (getAffectedRows(updateResult) !== 1) {
        throw new Error('Payment refund state transition failed');
      }

      const revokedCourseIds = await revokeUnbackedEnrollments(tx, payment, 'delete');

      await tx.insert(auditLogs).values({
        userId: null,
        action: 'update',
        entityType: 'payment',
        entityId: payment.id,
        oldValue: 'status: completed',
        newValue: 'status: refunded; reason: Stripe full refund webhook',
      });

      return {
        status: 'refunded' as const,
        paymentId: payment.id,
        revokedCourseIds,
      };
    });
  } catch (error) {
    if (!eventRecorded && isDuplicateKeyError(error)) {
      return { status: 'replayed' };
    }
    throw error;
  }
}

/**
 * Handles a verified Stripe `charge.dispute.created` webhook event.
 * Transitions a completed payment to `refunded` and revokes unbacked enrollments via `revokedAt`
 * (keeping the row so re-enrollment stays blocked until an admin reviews and restores access).
 */
export async function handleStripeChargeDisputeCreated({
  dispute,
  event,
}: {
  dispute: Stripe.Dispute;
  event: StripeEventIdentity;
}): Promise<StripeDisputeResult> {
  const paymentIntentId = extractPaymentIntentId(dispute.payment_intent);
  if (!paymentIntentId) {
    return { status: 'ignored_no_payment_intent' };
  }

  if (!event.id || !event.type) {
    throw new Error('Invalid Stripe event identity');
  }

  const metadataPaymentId = extractMetadataPaymentId(
    dispute.metadata,
    extractPaymentIntentMetadata(dispute.payment_intent),
    extractChargeMetadata(dispute.charge),
  );
  const candidate = await findStripePaymentCandidate(paymentIntentId, metadataPaymentId);
  if (!candidate) {
    return { status: 'payment_not_found' };
  }

  let eventRecorded = false;
  try {
    return await db.transaction(async (tx) => {
      const payment = await lockTargetPaymentAndPeers(tx, candidate, paymentIntentId);
      if (!payment) {
        return { status: 'payment_not_found' as const };
      }

      // Out-of-order delivery: dispute arrived before checkout.session.completed fulfilled the
      // local pending attempt. Do not consume stripeEvents so Stripe's retry processes cleanly.
      if (payment.status === 'pending') {
        return { status: 'retryable_unfulfilled' as const, paymentId: payment.id };
      }

      await tx.insert(stripeEvents).values({
        id: event.id,
        type: event.type,
        paymentId: payment.id,
        processedAt: new Date(),
      });
      eventRecorded = true;

      if (payment.status !== 'completed' && payment.status !== 'refunded') {
        return { status: 'already_handled' as const };
      }

      const previousStatus = payment.status;
      if (previousStatus === 'completed') {
        const updateResult = await tx
          .update(payments)
          .set({ status: 'refunded' })
          .where(and(eq(payments.id, payment.id), eq(payments.status, 'completed')));
        if (getAffectedRows(updateResult) !== 1) {
          throw new Error('Payment dispute state transition failed');
        }
      }

      const revokedCourseIds = await revokeUnbackedEnrollments(tx, payment, 'revoke');

      await tx.insert(auditLogs).values({
        userId: null,
        action: 'update',
        entityType: 'payment',
        entityId: payment.id,
        oldValue: `status: ${previousStatus}`,
        newValue: 'status: refunded; reason: Stripe chargeback dispute created',
      });

      return {
        status: 'disputed' as const,
        paymentId: payment.id,
        revokedCourseIds,
      };
    });
  } catch (error) {
    if (!eventRecorded && isDuplicateKeyError(error)) {
      return { status: 'replayed' };
    }
    throw error;
  }
}
