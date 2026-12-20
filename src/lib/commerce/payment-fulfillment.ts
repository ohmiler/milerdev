import Stripe from 'stripe';
import { createId } from '@paralleldrive/cuid2';
import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import { activePaymentColumns, type ActivePayment } from '@/lib/db/projections';
import {
  bundleCourses,
  bundles,
  auditLogs,
  courses,
  enrollments,
  paymentCourseGrants,
  payments,
  stripeEvents,
} from '@/lib/db/schema';
import {
  isPromptPayTransRefDuplicateError,
  isStripeEventDuplicateError,
} from '@/lib/db/safe-insert';
import { grantedCourseIds } from '@/lib/commerce/payment-grants';
import { createAuditLogValues, type AuditContext } from '@/lib/auditLog';

type PaymentTarget =
  | { type: 'course'; itemId: string }
  | { type: 'bundle'; itemId: string };

export type ExpectedStripePayment = PaymentTarget & { userId: string };

interface StripeEventIdentity {
  id: string;
  type: string;
}

interface FulfillmentEmailDetails {
  title: string;
  courseCount?: number;
  firstCourseSlug: string;
}

export type StripeFulfillmentResult =
  | {
      status: 'fulfilled' | 'already_fulfilled';
      payment: ActivePayment;
      emailDetails: FulfillmentEmailDetails | null;
    }
  | { status: 'replayed' }
  | { status: 'rejected'; code: string; retryable: boolean };

class FulfillmentRejection extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean = false,
  ) {
    super(code);
    this.name = 'FulfillmentRejection';
  }
}

function reject(code: string, retryable = false): never {
  throw new FulfillmentRejection(code, retryable);
}

export function decimalToMinorUnits(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;

  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? '').padEnd(2, '0'));
  const minorUnits = whole * BigInt(100) + fraction;
  if (minorUnits > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(minorUnits);
}

function getPaymentIntentId(session: Stripe.Checkout.Session): string | null {
  if (typeof session.payment_intent === 'string') return session.payment_intent;
  if (session.payment_intent && typeof session.payment_intent.id === 'string') {
    return session.payment_intent.id;
  }
  return null;
}

function readSessionIdentity(
  session: Stripe.Checkout.Session,
  expected?: ExpectedStripePayment,
): { paymentId: string; userId: string; target: PaymentTarget } {
  const metadata = session.metadata ?? {};
  const paymentId = metadata.paymentId;
  const userId = metadata.userId;
  const type = metadata.type;

  if (!paymentId || !userId || (type !== 'course' && type !== 'bundle')) {
    reject('INVALID_METADATA');
  }

  const itemId = type === 'course' ? metadata.courseId : metadata.bundleId;
  if (!itemId) reject('INVALID_TARGET_METADATA');

  if (
    expected
    && (expected.userId !== userId || expected.type !== type || expected.itemId !== itemId)
  ) {
    reject('EXPECTED_TARGET_MISMATCH');
  }

  return {
    paymentId,
    userId,
    target: { type, itemId } as PaymentTarget,
  };
}

type BatchStatement = Parameters<typeof db.batch>[0][number];
type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

function buildGuardedEnrollmentInsert(
  tx: TransactionClient,
  params: { userId: string; courseId: string; nowMs: number; paymentGuard: SQL },
): BatchStatement {
  // Column order matches `enrollments` in src/lib/db/schema.ts:
  // id, user_id, course_id, enrolled_at, progress_percent, completed_at, revoked_at.
  return tx
    .insert(enrollments)
    .select(
      sql`SELECT ${createId()}, ${params.userId}, ${params.courseId}, ${params.nowMs}, 0, NULL, NULL FROM ${payments} WHERE ${params.paymentGuard}`,
    )
    .onConflictDoNothing({ target: [enrollments.userId, enrollments.courseId] });
}

function buildGuardedCourseGrantInsert(
  tx: TransactionClient,
  params: { paymentId: string; courseId: string; nowMs: number; paymentGuard: SQL },
): BatchStatement {
  // Column order matches `paymentCourseGrants` in src/lib/db/schema.ts:
  // id, payment_id, course_id, created_at.
  return tx
    .insert(paymentCourseGrants)
    .select(
      sql`SELECT ${createId()}, ${params.paymentId}, ${params.courseId}, ${params.nowMs} FROM ${payments} WHERE ${params.paymentGuard}`,
    )
    .onConflictDoNothing({ target: [paymentCourseGrants.paymentId, paymentCourseGrants.courseId] });
}

function buildGuardedStripeEventInsert(
  tx: TransactionClient,
  params: { event: StripeEventIdentity; paymentId: string; nowMs: number; paymentGuard: SQL },
): BatchStatement {
  // Column order matches `stripeEvents` in src/lib/db/schema.ts:
  // id, type, payment_id, processed_at, created_at.
  return tx
    .insert(stripeEvents)
    .select(
      sql`SELECT ${params.event.id}, ${params.event.type}, ${params.paymentId}, ${params.nowMs}, ${params.nowMs} FROM ${payments} WHERE ${params.paymentGuard}`,
    );
}

function buildGuardedAuditLogInsert(
  tx: TransactionClient,
  params: { values: ReturnType<typeof createAuditLogValues>; nowMs: number; guard: SQL },
): BatchStatement {
  const { values } = params;
  // Column order matches `auditLogs` in src/lib/db/schema.ts:
  // id, user_id, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent, created_at.
  return tx
    .insert(auditLogs)
    .select(
      sql`SELECT ${createId()}, ${values.userId}, ${values.action}, ${values.entityType}, ${values.entityId}, ${values.oldValue}, ${values.newValue}, ${values.ipAddress}, ${values.userAgent}, ${params.nowMs} FROM ${payments} WHERE ${params.guard}`,
    );
}

/**
 * The single authority for turning a paid Stripe Checkout Session into access.
 * Metadata identifies an immutable local payment attempt; the database row is
 * then checked again and transitioned together with entitlement writes.
 */
export async function fulfillStripeCheckoutSession({
  session,
  event,
  expected,
}: {
  session: Stripe.Checkout.Session;
  event?: StripeEventIdentity;
  expected?: ExpectedStripePayment;
}): Promise<StripeFulfillmentResult> {
  if (session.payment_status !== 'paid') {
    return { status: 'rejected', code: 'SESSION_NOT_PAID', retryable: true };
  }

  let identity: ReturnType<typeof readSessionIdentity>;
  try {
    identity = readSessionIdentity(session, expected);
  } catch (error) {
    if (error instanceof FulfillmentRejection) {
      return { status: 'rejected', code: error.code, retryable: error.retryable };
    }
    throw error;
  }

  const stripeAmount = session.amount_total;
  const stripeCurrency = session.currency?.toLowerCase();
  const paymentIntentId = getPaymentIntentId(session);
  if (!Number.isSafeInteger(stripeAmount) || stripeAmount === null || !stripeCurrency || !paymentIntentId) {
    return { status: 'rejected', code: 'INCOMPLETE_STRIPE_PAYMENT', retryable: true };
  }

  let eventRecorded = false;
  try {
    const result: Extract<StripeFulfillmentResult, { payment: ActivePayment }> = await db.transaction(
      async (tx) => {
      if (event && (!event.id || !event.type)) reject('INVALID_EVENT');

      // Lock the payment row before anything else. A replay then waits for an admin refund that
      // is in flight and sees 'refunded' once it commits, instead of re-granting from a stale read
      // after the refund deleted the enrollment. Locking first also queues concurrent events for
      // one session behind a single lock rather than deadlocking on the event row's FK check.
      const [payment] = await tx
        .select(activePaymentColumns)
        .from(payments)
        .where(eq(payments.id, identity.paymentId))
        .limit(1);

      if (!payment) reject('PAYMENT_NOT_FOUND', true);

      if (payment.method !== 'stripe') reject('PAYMENT_METHOD_MISMATCH');
      if (payment.userId !== identity.userId) reject('PAYMENT_OWNER_MISMATCH');

      const isCourse = identity.target.type === 'course';
      if (
        (isCourse && (payment.courseId !== identity.target.itemId || payment.bundleId !== null))
        || (!isCourse && (payment.bundleId !== identity.target.itemId || payment.courseId !== null))
      ) {
        reject('PAYMENT_TARGET_MISMATCH');
      }

      const databaseAmount = decimalToMinorUnits(payment.amount.toString());
      if (databaseAmount === null || databaseAmount !== stripeAmount) {
        reject('PAYMENT_AMOUNT_MISMATCH');
      }
      if (payment.currency.toLowerCase() !== stripeCurrency) {
        reject('PAYMENT_CURRENCY_MISMATCH');
      }

      if (payment.status === 'refunded' || payment.status === 'failed' || payment.status === 'verifying') {
        reject(`PAYMENT_STATUS_${payment.status.toUpperCase()}`);
      }
      if (payment.status !== 'pending' && payment.status !== 'completed') {
        reject('PAYMENT_STATUS_INVALID');
      }
      if (payment.status === 'completed' && payment.stripePaymentId && payment.stripePaymentId !== paymentIntentId) {
        reject('PAYMENT_INTENT_MISMATCH');
      }

      const wasCompleted = payment.status === 'completed';

      // Resolve target courses and email metadata before mutating so all entitlement
      // writes and stripeEvents deduplication commit together in one atomic D1 batch.
      let emailDetails: FulfillmentEmailDetails | null = null;
      let courseIdsToGrant: string[] = [];
      let shouldRecordGrants = false;

      if (identity.target.type === 'course') {
        courseIdsToGrant = [identity.target.itemId];
        const course = await tx.query.courses.findFirst({
          where: eq(courses.id, identity.target.itemId),
          columns: { title: true, slug: true },
        });
        if (course) {
          emailDetails = { title: course.title, firstCourseSlug: course.slug };
        }
      } else {
        const existingGrants = wasCompleted ? await grantedCourseIds(tx, payment.id) : [];

        if (existingGrants.length > 0) {
          // Replay on an already-completed bundle payment with recorded grants:
          // repair enrollments strictly for the originally granted courses so later
          // additions to bundle_courses cannot expand entitlements on replay, and still
          // populate emailDetails so a webhook arriving after the return page sends emails.
          courseIdsToGrant = existingGrants;

          const D1_IN_CHUNK_SIZE = 90;
          const loadGrantedCourses = async () => {
            const results: Array<{ id: string; slug: string }> = [];
            for (let i = 0; i < existingGrants.length; i += D1_IN_CHUNK_SIZE) {
              const chunk = existingGrants.slice(i, i + D1_IN_CHUNK_SIZE);
              const rows = await tx
                .select({ id: courses.id, slug: courses.slug })
                .from(courses)
                .where(inArray(courses.id, chunk));
              results.push(...rows);
            }
            return results;
          };

          const [[bundle], grantedCourses] = await Promise.all([
            tx
              .select({ title: bundles.title })
              .from(bundles)
              .where(eq(bundles.id, identity.target.itemId))
              .limit(1),
            loadGrantedCourses(),
          ]);
          const firstSlug = grantedCourses.find((c) => c.id === existingGrants[0])?.slug
            ?? grantedCourses[0]?.slug
            ?? '';
          if (bundle) {
            emailDetails = {
              title: bundle.title,
              courseCount: existingGrants.length,
              firstCourseSlug: firstSlug,
            };
          }
        } else {
          const includedCourses = await tx
            .select({ courseId: bundleCourses.courseId, courseSlug: courses.slug })
            .from(bundleCourses)
            .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
            .where(eq(bundleCourses.bundleId, identity.target.itemId));

          courseIdsToGrant = includedCourses.map((course) => course.courseId);
          shouldRecordGrants = courseIdsToGrant.length > 0;

          const [bundle] = await tx
            .select()
            .from(bundles)
            .where(eq(bundles.id, identity.target.itemId))
            .limit(1);
          if (bundle) {
            emailDetails = {
              title: bundle.title,
              courseCount: includedCourses.length,
              firstCourseSlug: includedCourses[0]?.courseSlug ?? '',
            };
          }
        }
      }

      const nowMs = Date.now();
      const paymentGuard = wasCompleted
        ? and(
            eq(payments.id, payment.id),
            eq(payments.status, 'completed'),
            or(eq(payments.stripePaymentId, paymentIntentId), isNull(payments.stripePaymentId)),
          )!
        : and(
            eq(payments.id, payment.id),
            eq(payments.status, 'completed'),
            eq(payments.stripePaymentId, paymentIntentId),
          )!;

      const updateIndex = !wasCompleted ? 0 : -1;
      const eventIndex = event ? (updateIndex >= 0 ? 1 : 0) : -1;

      const batchStatements: BatchStatement[] = [
        ...(!wasCompleted
          ? [
              tx
                .update(payments)
                .set({ status: 'completed', stripePaymentId: paymentIntentId })
                .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending'))),
            ]
          : []),
        ...(event
          ? [
              buildGuardedStripeEventInsert(tx, {
                event,
                paymentId: identity.paymentId,
                nowMs,
                paymentGuard,
              }),
            ]
          : []),
        ...courseIdsToGrant.map((courseId) =>
          buildGuardedEnrollmentInsert(tx, {
            userId: identity.userId,
            courseId,
            nowMs,
            paymentGuard,
          }),
        ),
        ...(shouldRecordGrants
          ? courseIdsToGrant.map((courseId) =>
              buildGuardedCourseGrantInsert(tx, {
                paymentId: payment.id,
                courseId,
                nowMs,
                paymentGuard,
              }),
            )
          : []),
      ];

      let batchResults: unknown[] = [];
      if (batchStatements.length > 0) {
        batchResults = await tx.batch(batchStatements as [BatchStatement, ...BatchStatement[]]);
      }
      if (event) {
        eventRecorded = true;
      }

      if (updateIndex >= 0 && getAffectedRows(batchResults[updateIndex]) !== 1) {
        const [raced] = await tx
          .select(activePaymentColumns)
          .from(payments)
          .where(eq(payments.id, payment.id))
          .limit(1);
        if (raced?.status === 'completed') {
          if (raced.stripePaymentId && raced.stripePaymentId !== paymentIntentId) {
            reject('PAYMENT_INTENT_MISMATCH');
          }
          return {
            status: 'already_fulfilled',
            payment: raced,
            emailDetails,
          };
        }
        reject('PAYMENT_STATE_RACE', true);
      }

      if (wasCompleted && eventIndex >= 0 && getAffectedRows(batchResults[eventIndex]) === 0) {
        reject('PAYMENT_STATE_RACE', true);
      }

      return {
        status: wasCompleted ? 'already_fulfilled' : 'fulfilled',
        payment: { ...payment, status: 'completed', stripePaymentId: paymentIntentId },
        emailDetails,
      };
    });

    return result;
  } catch (error) {
    if (event && !eventRecorded && isStripeEventDuplicateError(error)) {
      return { status: 'replayed' };
    }
    if (error instanceof FulfillmentRejection) {
      return { status: 'rejected', code: error.code, retryable: error.retryable };
    }
    throw error;
  }
}

export type StripeSessionExpiredResult =
  | { status: 'ignored_no_payment_id' }
  | { status: 'payment_not_found' }
  | { status: 'replayed' }
  | { status: 'already_handled' }
  | { status: 'expired'; paymentId: string };

/** Marks a local pending Stripe attempt as `failed` when Stripe expires its Checkout Session. */
export async function expireStripeCheckoutSession({
  session,
  event,
}: {
  session: Stripe.Checkout.Session;
  event: StripeEventIdentity;
}): Promise<StripeSessionExpiredResult> {
  const paymentId = session.metadata?.paymentId?.trim();
  if (!paymentId) {
    return { status: 'ignored_no_payment_id' };
  }
  if (!event.id || !event.type) {
    throw new Error('Invalid Stripe event identity');
  }

  let eventRecorded = false;
  try {
    return await db.transaction(async (tx) => {
      const [payment] = await tx
        .select(activePaymentColumns)
        .from(payments)
        .where(eq(payments.id, paymentId))
        .limit(1);

      if (!payment || payment.method !== 'stripe') {
        return { status: 'payment_not_found' as const };
      }

      if (payment.status !== 'pending') {
        await tx.insert(stripeEvents).values({
          id: event.id,
          type: event.type,
          paymentId: payment.id,
          processedAt: new Date(),
        });
        eventRecorded = true;
        return { status: 'already_handled' as const };
      }

      const [, updateResult] = await tx.batch([
        tx.insert(stripeEvents).values({
          id: event.id,
          type: event.type,
          paymentId: payment.id,
          processedAt: new Date(),
        }),
        tx
          .update(payments)
          .set({ status: 'failed' })
          .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending'))),
      ]);
      eventRecorded = true;

      if (getAffectedRows(updateResult) !== 1) {
        return { status: 'already_handled' as const };
      }

      return { status: 'expired' as const, paymentId: payment.id };
    });
  } catch (error) {
    if (!eventRecorded && isStripeEventDuplicateError(error)) {
      return { status: 'replayed' };
    }
    throw error;
  }
}

export type ManualPaymentFulfillmentResult =
  | { status: 'fulfilled' | 'already_fulfilled'; payment: ActivePayment; enrolledCount: number }
  | { status: 'rejected'; code: string; retryable: boolean };

/** Complete a non-Stripe payment from an explicit, audited admin action. */
export async function fulfillManualPayment({
  paymentId,
  allowedMethod,
  actorId,
  reason,
  promptpayTransRef,
  auditContext,
}: {
  paymentId: string;
  allowedMethod?: 'promptpay' | 'bank_transfer';
  actorId: string;
  reason: string;
  promptpayTransRef?: string;
  auditContext?: AuditContext;
}): Promise<ManualPaymentFulfillmentResult> {
  if (!actorId || reason.trim().length < 5) {
    return { status: 'rejected', code: 'INVALID_AUDIT_CONTEXT', retryable: false };
  }

  let normalizedTransRef: string | undefined;
  if (promptpayTransRef !== undefined) {
    const trimmed = promptpayTransRef.trim();
    if (trimmed.length === 0 || trimmed.length > 255) {
      return { status: 'rejected', code: 'INVALID_SLIP_REFERENCE', retryable: false };
    }
    normalizedTransRef = trimmed;
  }

  try {
    const result: Extract<ManualPaymentFulfillmentResult, { payment: ActivePayment }> = await db.transaction(async (tx) => {
      const [payment] = await tx
        .select(activePaymentColumns)
        .from(payments)
        .where(eq(payments.id, paymentId))
        .limit(1);

      if (!payment) reject('PAYMENT_NOT_FOUND');
      if (payment.method === 'stripe') reject('STRIPE_MANUAL_COMPLETION_FORBIDDEN');
      if (allowedMethod && payment.method !== allowedMethod) reject('PAYMENT_METHOD_MISMATCH');
      if (!payment.userId) reject('PAYMENT_OWNER_MISSING');
      if (!!payment.courseId === !!payment.bundleId) reject('PAYMENT_TARGET_INVALID');
      if (payment.status === 'refunded') reject('PAYMENT_STATUS_REFUNDED');
      if (payment.status === 'completed') {
        return { status: 'already_fulfilled', payment, enrolledCount: 0 };
      }
      if (!['pending', 'verifying', 'failed'].includes(payment.status)) {
        reject('PAYMENT_STATUS_INVALID');
      }

      let courseIdsToGrant: string[] = [];
      let isBundle = false;
      if (payment.courseId) {
        courseIdsToGrant = [payment.courseId];
      } else if (payment.bundleId) {
        isBundle = true;
        const includedCourses = await tx
          .select({ courseId: bundleCourses.courseId })
          .from(bundleCourses)
          .where(eq(bundleCourses.bundleId, payment.bundleId));
        if (includedCourses.length === 0) reject('BUNDLE_HAS_NO_COURSES');
        courseIdsToGrant = includedCourses.map((course) => course.courseId);
      }

      const nextRetryCount = (payment.retryCount ?? 0) + 1;
      const retryAt = new Date();
      const retryAtMs = retryAt.getTime();
      const manualPaymentGuard = and(
        eq(payments.id, payment.id),
        eq(payments.status, 'completed'),
        eq(payments.retryCount, nextRetryCount),
        sql`${payments.lastRetryAt} = ${retryAtMs}`,
        ...(normalizedTransRef ? [eq(payments.promptpayTransRef, normalizedTransRef)] : []),
      )!;
      const manualAuditGuard = and(
        manualPaymentGuard,
        sql`NOT EXISTS (
          SELECT 1 FROM ${auditLogs}
          WHERE ${auditLogs.entityType} = 'payment'
            AND ${auditLogs.entityId} = ${payment.id}
            AND ${auditLogs.action} = 'update'
            AND ${auditLogs.newValue} LIKE 'status: completed; manual approval;%'
        )`,
      )!;
      const auditValues = createAuditLogValues({
        userId: actorId,
        action: 'update',
        entityType: 'payment',
        entityId: payment.id,
        oldValue: `status: ${payment.status}`,
        newValue: `status: completed; manual approval; reason: ${reason.trim()}`,
      }, auditContext ?? { ipAddress: null, userAgent: null });

      const batchStatements: BatchStatement[] = [
        tx
          .update(payments)
          .set({
            status: 'completed',
            retryCount: nextRetryCount,
            lastRetryAt: retryAt,
            ...(normalizedTransRef ? { promptpayTransRef: normalizedTransRef } : {}),
          })
          .where(and(eq(payments.id, payment.id), eq(payments.status, payment.status))),
        ...courseIdsToGrant.map((courseId) =>
          buildGuardedEnrollmentInsert(tx, {
            userId: payment.userId!,
            courseId,
            nowMs: retryAtMs,
            paymentGuard: manualPaymentGuard,
          }),
        ),
        ...(isBundle
          ? courseIdsToGrant.map((courseId) =>
              buildGuardedCourseGrantInsert(tx, {
                paymentId: payment.id,
                courseId,
                nowMs: retryAtMs,
                paymentGuard: manualPaymentGuard,
              }),
            )
          : []),
        buildGuardedAuditLogInsert(tx, {
          values: auditValues,
          nowMs: retryAtMs,
          guard: manualAuditGuard,
        }),
      ];

      let batchResults: unknown[];
      try {
        batchResults = await tx.batch(batchStatements as [BatchStatement, ...BatchStatement[]]);
      } catch (error) {
        if (normalizedTransRef && isPromptPayTransRefDuplicateError(error)) {
          reject('DUPLICATE_SLIP_REFERENCE');
        }
        throw error;
      }

      if (getAffectedRows(batchResults[0]) !== 1) reject('PAYMENT_STATE_RACE', true);

      let enrolledCount = 0;
      for (let i = 0; i < courseIdsToGrant.length; i++) {
        const affected = getAffectedRows(batchResults[1 + i]);
        if (affected === null || affected > 0) enrolledCount += 1;
      }

      return {
        status: 'fulfilled',
        payment: {
          ...payment,
          status: 'completed',
          ...(normalizedTransRef ? { promptpayTransRef: normalizedTransRef } : {}),
        },
        enrolledCount,
      };
    });

    return result;
  } catch (error) {
    if (error instanceof FulfillmentRejection) {
      return { status: 'rejected', code: error.code, retryable: error.retryable };
    }
    throw error;
  }
}
