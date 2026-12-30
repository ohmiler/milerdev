/** How long the buyer is shown how to pay an attempt. Then its QR is taken down. */
export const PROMPTPAY_INTENT_TTL_MS = 30 * 60 * 1000;

/**
 * How long an attempt still takes a slip. It outlives the time to pay, because money may already have left the
 * buyer's bank when the 30 minutes end. When the transfer itself was made is checked against the slip
 * (see promptpay-slip-time.ts), so the longer window here does not keep an old price open for a day.
 */
export const PROMPTPAY_SLIP_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * An open attempt is handed back only while the buyer still has time to transfer and return with the slip.
 * With less, a new attempt is safer: it also accepts a slip transferred up to two hours before it
 * (see promptpay-slip-time.ts), so money already sent for the old one is not lost.
 */
export const PROMPTPAY_INTENT_MIN_REUSE_MS = 10 * 60 * 1000;

type PromptPayIntentStatus =
  | 'pending'
  | 'completed'
  | 'failed'
  | 'refunded'
  | 'verifying';

export type PromptPayIntentRecord = {
  id: string;
  userId: string | null;
  courseId: string | null;
  bundleId: string | null;
  amount: string;
  currency: string;
  method: 'stripe' | 'promptpay' | 'bank_transfer';
  status: PromptPayIntentStatus;
  promptpayTransRef?: string | null;
  createdAt: Date | null;
};

export type PromptPayIntentErrorCode =
  | 'PAYMENT_OWNER_MISMATCH'
  | 'PAYMENT_METHOD_MISMATCH'
  | 'PAYMENT_TARGET_MISMATCH'
  | 'PAYMENT_INTENT_EXPIRED'
  | 'PAYMENT_AMOUNT_INVALID'
  | `PAYMENT_STATUS_${Uppercase<PromptPayIntentStatus>}`;

export type PromptPayIntentClaim =
  | { status: 'claimable' | 'already_fulfilled'; amount: number }
  | { status: 'slip_passed'; amount: number; promptpayTransRef: string };

export class PromptPayIntentError extends Error {
  constructor(readonly code: PromptPayIntentErrorCode) {
    super(code);
    this.name = 'PromptPayIntentError';
  }
}

function fail(code: PromptPayIntentErrorCode): never {
  throw new PromptPayIntentError(code);
}

export function assertPromptPayIntentClaim(
  payment: PromptPayIntentRecord,
  {
    userId,
    targetType,
    now = new Date(),
  }: {
    userId: string;
    targetType: 'course' | 'bundle';
    now?: Date;
  },
): PromptPayIntentClaim {
  if (payment.userId !== userId) fail('PAYMENT_OWNER_MISMATCH');
  if (payment.method !== 'promptpay') fail('PAYMENT_METHOD_MISMATCH');

  const hasCourse = Boolean(payment.courseId);
  const hasBundle = Boolean(payment.bundleId);
  if (
    hasCourse === hasBundle
    || (targetType === 'course' && !hasCourse)
    || (targetType === 'bundle' && !hasBundle)
  ) {
    fail('PAYMENT_TARGET_MISMATCH');
  }

  const amount = Number(payment.amount);
  if (!Number.isFinite(amount) || amount <= 0 || payment.currency !== 'THB') {
    fail('PAYMENT_AMOUNT_INVALID');
  }

  if (payment.status === 'completed') {
    return { status: 'already_fulfilled', amount };
  }
  // A locked payment holds a bank reference only when its slip passed every check and giving access then failed
  // (see fulfillPromptPayIntent). The buyer has paid, so this never expires.
  if (payment.status === 'verifying' && payment.promptpayTransRef) {
    return { status: 'slip_passed', amount, promptpayTransRef: payment.promptpayTransRef };
  }
  if (payment.status !== 'pending') {
    fail(`PAYMENT_STATUS_${payment.status.toUpperCase()}` as PromptPayIntentErrorCode);
  }

  if (
    !payment.createdAt
    || now.getTime() - payment.createdAt.getTime() >= PROMPTPAY_SLIP_WINDOW_MS
    || payment.createdAt.getTime() > now.getTime()
  ) {
    fail('PAYMENT_INTENT_EXPIRED');
  }

  return { status: 'claimable', amount };
}

/** Whether pressing buy again should return this attempt instead of creating a second one. */
export function canReusePromptPayIntent(
  payment: PromptPayIntentRecord,
  { userId, targetType, amount, now }: {
    userId: string;
    targetType: 'course' | 'bundle';
    amount: number;
    now: Date;
  },
): boolean {
  if (!payment.createdAt) return false;
  const msLeft = payment.createdAt.getTime() + PROMPTPAY_INTENT_TTL_MS - now.getTime();
  if (msLeft < PROMPTPAY_INTENT_MIN_REUSE_MS) return false;
  try {
    const claim = assertPromptPayIntentClaim(payment, { userId, targetType, now });
    // A slip is checked against the attempt's own amount, so an attempt at an old price is never reused.
    return claim.status === 'claimable' && claim.amount.toFixed(2) === amount.toFixed(2);
  } catch {
    return false;
  }
}
