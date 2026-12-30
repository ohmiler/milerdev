import 'server-only';

import { NextResponse } from 'next/server';
import { z } from 'zod';

import { auth } from '@/lib/auth';
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import { sendEnrollmentEmail, sendPaymentConfirmation } from '@/lib/notifications/email';
import { runInBackground } from '@/lib/runtime/background';
import { logError, logEvent } from '@/lib/error-handler';
import { decimalToMinorUnits } from '@/lib/commerce/payment-fulfillment';
import {
  claimPromptPayIntent,
  fulfillPromptPayIntent,
  recordSlipRefusal,
  releasePromptPayIntent,
} from '@/lib/commerce/promptpay-fulfillment';
import { PromptPayIntentError } from '@/lib/commerce/promptpay-intent';
import { slipTimeProblem, slipTransferredAt, type SlipTimeProblem } from '@/lib/commerce/promptpay-slip-time';
import { matchesImageSignature } from '@/lib/media/image-signature';
import { getClientThrottleKey, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';

const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_SLIP_REQUEST_BYTES = 6 * 1024 * 1024;
const SLIP_VERIFY_IP_LIMIT = { maxRequests: 20, windowMs: 60_000 } as const;
const SLIP_VERIFY_DAILY_LIMIT = { maxRequests: 30, windowMs: 24 * 60 * 60 * 1000 } as const;
const SLIP_VERIFY_INTENT_LIMIT = { maxRequests: 5, windowMs: 30 * 60 * 1000 } as const;

// SlipOK error codes mapped to fixed Thai user-facing messages so upstream operational
// errors (API key, branch quota, account billing) are never reflected directly to clients.
const SLIPOK_WRONG_RECEIVER = 1014;
const WRONG_RECEIVER_ERROR = 'สลิปนี้ไม่ได้โอนเข้าบัญชีของ MilerDev กรุณาตรวจสอบบัญชีปลายทาง';
const AMOUNT_MISMATCH_ERROR = 'ยอดเงินในสลิปไม่ตรงกับยอดที่ต้องชำระ กรุณาตรวจสอบสลิปหรือติดต่อทีมงาน';
const GENERIC_SLIP_ERROR = 'ไม่สามารถตรวจสอบสลิปได้ กรุณาลองใหม่';
const PROVIDER_UNREACHABLE_ERROR = 'ไม่สามารถเชื่อมต่อระบบตรวจสอบสลิปได้ กรุณาลองใหม่';
// With log=true SlipOK remembers every slip it accepted, so a buyer whose slip we then refused gets 1012 on
// the next try. They have paid: never ask them for a new transfer.
const SLIP_ALREADY_SUBMITTED_ERROR = 'สลิปนี้เคยส่งตรวจแล้ว อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง';
const SLIPOK_ACCOUNT_ERROR = 'ระบบตรวจสลิปขัดข้อง ไม่เกี่ยวกับสลิปของคุณ อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง';

// Our SlipOK account, not the slip: wrong branch, wrong key, expired package, used-up quota, no package.
// Every buyer fails until the owner fixes it.
const SLIPOK_ACCOUNT_CODES: ReadonlySet<number> = new Set([1001, 1002, 1003, 1004, 1015]);

const SLIPOK_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  1007: 'ไม่สามารถอ่านข้อมูลสลิปได้ กรุณาตรวจสอบรูปสลิปให้ชัดเจนแล้วลองใหม่',
  1008: 'ไม่สามารถอ่านข้อมูลสลิปได้ กรุณาตรวจสอบรูปสลิปให้ชัดเจนแล้วลองใหม่',
  1009: 'ระบบธนาคารปลายทางขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง',
  1010: 'ธนาคารยังอยู่ระหว่างตรวจสอบรายการ กรุณารอสักครู่แล้วลองใหม่',
  1011: 'ไม่พบรายการโอนของสลิปนี้ในระบบธนาคาร หากโอนแล้วอย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง',
  1012: SLIP_ALREADY_SUBMITTED_ERROR,
  1013: AMOUNT_MISMATCH_ERROR,
  [SLIPOK_WRONG_RECEIVER]: WRONG_RECEIVER_ERROR,
};

/**
 * Records why a slip was refused, as a fixed label only: no slip contents, reference or buyer.
 * 'error' marks a failure on our side, or one that leaves the payment locked, that the owner must act on.
 */
function logRefusal(reason: string, level: 'warn' | 'error' = 'warn') {
  logEvent(`commerce.promptpay.slip_refused.${reason}`, level);
}

function slipOkRefusal(code: number | undefined): [reason: string, level: 'warn' | 'error'] {
  // The code comes from outside, so only one that looks like a SlipOK code is copied into the log.
  if (code === undefined || !Number.isInteger(code) || code < 1000 || code > 1999) return ['slipok_unknown_code', 'error'];
  return [`slipok_${code}`, SLIPOK_ACCOUNT_CODES.has(code) ? 'error' : 'warn'];
}

function mapSlipOkErrorMessage(code: number | undefined): string {
  if (code !== undefined && SLIPOK_ACCOUNT_CODES.has(code)) return SLIPOK_ACCOUNT_ERROR;
  if (typeof code === 'number' && code in SLIPOK_ERROR_MESSAGES) {
    return SLIPOK_ERROR_MESSAGES[code];
  }
  return GENERIC_SLIP_ERROR;
}

interface SlipReceiver {
  displayName?: unknown;
  name?: unknown;
  proxy?: { type?: unknown; value?: unknown } | null;
  account?: { type?: unknown; value?: unknown } | null;
}

/** A field of the wrong type counts as missing, so the checks below refuse the slip instead of failing on it. */
const orMissing = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

const slipOkAnswerSchema = z.object({
  success: orMissing(z.boolean()),
  code: orMissing(z.number()),
  data: orMissing(z.object({
    code: orMissing(z.number()),
    amount: orMissing(z.number()),
    transRef: orMissing(z.string().trim().min(1).max(255)),
    transTimestamp: orMissing(z.string()),
    transDate: orMissing(z.string()),
    transTime: orMissing(z.string()),
    receiver: orMissing(z.custom<SlipReceiver>((value) => typeof value === 'object' && value !== null)),
  })),
});

// The buyer sent a slip for their own payment, but the attempt no longer takes one. The owner should know.
const RECORDED_CLAIM_REFUSALS: ReadonlySet<string> = new Set(['PAYMENT_INTENT_EXPIRED', 'PAYMENT_STATUS_FAILED']);

const slipTimeErrors: Record<SlipTimeProblem, string> = {
  unknown_time: 'ไม่สามารถอ่านเวลาโอนจากสลิปได้ กรุณาลองใหม่หรือติดต่อทีมงาน',
  too_old: 'สลิปนี้โอนไว้นานก่อนสร้างรายการนี้ ระบบยืนยันเองไม่ได้ อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง',
  too_late: 'สลิปนี้โอนหลังรายการหมดเวลาไปนาน ระบบยืนยันเองไม่ได้ อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง',
  in_future: 'เวลาโอนในสลิปไม่ถูกต้อง กรุณาติดต่อทีมงาน',
};

function matchesExpectedReceiver(receiver: SlipReceiver | undefined): boolean {
  const rawExpectedDigits = (process.env.SLIPOK_EXPECTED_RECEIVER_DIGITS ?? '').trim();
  const expectedName = (process.env.SLIPOK_EXPECTED_RECEIVER_NAME ?? '').trim().toLowerCase();

  // When neither env var is configured, rely on SlipOK log=true / error 1014 verification.
  if (!rawExpectedDigits && !expectedName) {
    return true;
  }

  if (!receiver || typeof receiver !== 'object') {
    return false;
  }

  if (rawExpectedDigits) {
    const expectedDigits = rawExpectedDigits
      .split(',')
      .map((entry) => entry.replace(/\D/g, ''))
      .filter((entry) => entry.length > 0);
    if (expectedDigits.length === 0) return false;

    const receiverDigits = [receiver.proxy?.value, receiver.account?.value]
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.replace(/\D/g, ''))
      .filter((digits) => digits.length > 0);

    const digitsMatched = receiverDigits.some((actualDigits) =>
      expectedDigits.some((allowedSuffix) => actualDigits.endsWith(allowedSuffix)),
    );
    if (!digitsMatched) return false;
  }

  if (expectedName) {
    const receiverNames = [receiver.displayName, receiver.name]
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim().toLowerCase())
      .filter((name) => name.length > 0);

    const nameMatched = receiverNames.some((actualName) => actualName.includes(expectedName));
    if (!nameMatched) return false;
  }

  return true;
}

function rateLimiterUnavailable() {
  logRefusal('rate_limiter_unavailable', 'error');
  return authRateLimitUnavailableResponse();
}

function tooManySlips(resetTime: number) {
  logRefusal('rate_limited');
  return rateLimitResponse(resetTime);
}

/** Sends a claimed payment's slip to SlipOK and gives back its bank reference, or the answer for the buyer. */
async function checkSlip({ paymentId, userId, slipFile, amount, intentCreatedAt }: {
  paymentId: string;
  userId: string;
  slipFile: File;
  amount: number;
  intentCreatedAt: Date | null;
}): Promise<{ promptpayTransRef: string } | { response: NextResponse }> {
  /** Says why in the log and on the payment, then unlocks it so that the buyer can send a slip again. */
  const refuse = async (reason: string, error: string, { status = 400, level = 'warn' as 'warn' | 'error' } = {}) => {
    logRefusal(reason, level);
    await recordSlipRefusal({ paymentId, userId, reason });
    await releasePromptPayIntent(paymentId);
    return { response: NextResponse.json({ success: false, error }, { status }) };
  };

  const providerForm = new FormData();
  providerForm.append('files', slipFile);
  providerForm.append('amount', amount.toString());
  // Required: with log=true SlipOK checks the receiver against the account bound to the
  // branch (error 1014) and rejects slips it has seen before. Without it, neither check runs.
  providerForm.append('log', 'true');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  let answer: unknown;
  try {
    const response = await fetch(
      `https://api.slipok.com/api/line/apikey/${(process.env.SLIPOK_BRANCH_ID || '').trim()}`,
      {
        method: 'POST',
        headers: { 'x-authorization': (process.env.SLIPOK_API_KEY || '').trim() },
        body: providerForm,
        signal: controller.signal,
      },
    );
    answer = await response.json();
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'AbortError';
    if (!timedOut) return await refuse('slipok_unreachable', PROVIDER_UNREACHABLE_ERROR, { status: 503, level: 'error' });
    // SlipOK may still have accepted the slip, so a timeout keeps the payment locked for the owner to settle.
    logRefusal('slipok_timeout', 'error');
    await recordSlipRefusal({ paymentId, userId, reason: 'slipok_timeout' });
    return {
      response: NextResponse.json({
        success: false,
        error: 'การตรวจสอบใช้เวลานานเกินไป ระบบจะเก็บรายการไว้เพื่อตรวจสอบ',
      }, { status: 503 }),
    };
  } finally {
    clearTimeout(timeout);
  }

  const parsed = slipOkAnswerSchema.safeParse(answer);
  if (!parsed.success) {
    return refuse('slipok_bad_answer', PROVIDER_UNREACHABLE_ERROR, { status: 503, level: 'error' });
  }
  const { success, code, data } = parsed.data;

  if (!success) {
    const providerCode = code ?? data?.code;
    const [reason, level] = slipOkRefusal(providerCode);
    return refuse(reason, mapSlipOkErrorMessage(providerCode), { level });
  }
  const expectedAmountMinor = Number.isFinite(amount) ? decimalToMinorUnits(String(amount)) : null;
  const slipAmountMinor = data?.amount === undefined ? null : decimalToMinorUnits(String(data.amount));
  if (expectedAmountMinor === null || slipAmountMinor !== expectedAmountMinor) {
    return refuse('amount_mismatch', AMOUNT_MISMATCH_ERROR);
  }
  if (!data?.transRef) return refuse('no_reference', GENERIC_SLIP_ERROR);
  if (!matchesExpectedReceiver(data.receiver)) return refuse('wrong_receiver', WRONG_RECEIVER_ERROR);

  const timeProblem = slipTimeProblem(slipTransferredAt(data), intentCreatedAt, new Date());
  if (timeProblem) return refuse(`time_${timeProblem}`, slipTimeErrors[timeProblem]);

  return { promptpayTransRef: data.transRef };
}

export async function handlePromptPaySlip(
  request: Request,
  targetType: 'course' | 'bundle',
) {
  // What the failure handling below may act on: the buyer's payment, and how far this try got with it.
  let attempt: { paymentId: string; userId: string } | null = null;
  let stage: 'claiming' | 'checking' | 'granting' | 'done' = 'claiming';
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const userId = session.user.id!;

    const rateLimit = await consumeAuthRateLimit({
      namespace: 'slip-verify',
      identifier: session.user.id!,
      ...rateLimits.sensitive,
    }).catch(() => null);
    if (!rateLimit) return rateLimiterUnavailable();
    if (!rateLimit.success) return tooManySlips(rateLimit.resetTime);

    const ipRateLimit = await consumeAuthRateLimit({
      namespace: 'slip-verify-ip',
      identifier: getClientThrottleKey(request),
      ...SLIP_VERIFY_IP_LIMIT,
    }).catch(() => null);
    if (!ipRateLimit) return rateLimiterUnavailable();
    if (!ipRateLimit.success) return tooManySlips(ipRateLimit.resetTime);

    const dailyRateLimit = await consumeAuthRateLimit({
      namespace: 'slip-verify-daily',
      identifier: session.user.id!,
      ...SLIP_VERIFY_DAILY_LIMIT,
    }).catch(() => null);
    if (!dailyRateLimit) return rateLimiterUnavailable();
    if (!dailyRateLimit.success) return tooManySlips(dailyRateLimit.resetTime);

    const rawContentLength = request.headers.get('content-length')?.trim();
    if (rawContentLength !== undefined) {
      const contentLength = /^\d+$/.test(rawContentLength) ? Number(rawContentLength) : NaN;
      if (!Number.isSafeInteger(contentLength) || contentLength <= 0 || contentLength > MAX_SLIP_REQUEST_BYTES) {
        logRefusal('file_too_large');
        return NextResponse.json({ error: 'ไฟล์ต้องมีขนาดไม่เกิน 5MB' }, { status: 413 });
      }
    }

    const formData = await request.formData();
    const slipFile = formData.get('slip');
    const paymentId = formData.get('paymentId');
    if (!(slipFile instanceof File) || typeof paymentId !== 'string' || !paymentId) {
      logRefusal('missing_fields');
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    if (!allowedTypes.has(slipFile.type)) {
      logRefusal('file_type');
      return NextResponse.json({ error: 'รองรับเฉพาะไฟล์ JPG, PNG, WEBP เท่านั้น' }, { status: 400 });
    }
    if (slipFile.size > 5 * 1024 * 1024) {
      logRefusal('file_too_large');
      return NextResponse.json({ error: 'ไฟล์ต้องมีขนาดไม่เกิน 5MB' }, { status: 400 });
    }
    const headerBytes = new Uint8Array(await slipFile.slice(0, 12).arrayBuffer());
    if (!matchesImageSignature(headerBytes, slipFile.type)) {
      logRefusal('file_signature');
      return NextResponse.json(
        { error: 'ไฟล์ที่อัปโหลดไม่ใช่รูปภาพที่ถูกต้อง กรุณาใช้ไฟล์ JPG, PNG หรือ WEBP' },
        { status: 400 },
      );
    }

    // Scope the pre-claim bucket by authenticated member + paymentId so another
    // member cannot exhaust the legitimate buyer's verification quota before ownership is checked.
    const intentRateLimit = await consumeAuthRateLimit({
      namespace: 'slip-verify-intent',
      identifier: `${session.user.id}:${paymentId}`,
      ...SLIP_VERIFY_INTENT_LIMIT,
    }).catch(() => null);
    if (!intentRateLimit) return rateLimiterUnavailable();
    if (!intentRateLimit.success) return tooManySlips(intentRateLimit.resetTime);

    attempt = { paymentId, userId };
    const claim = await claimPromptPayIntent({
      paymentId,
      userId,
      targetType,
    });
    if (claim.status === 'already_fulfilled') {
      return NextResponse.json({ success: true, paymentId, alreadyFulfilled: true });
    }
    stage = 'checking';

    // A slip that passed on an earlier try is not checked again: SlipOK would refuse it as already used.
    const checked = claim.status === 'slip_passed'
      ? { promptpayTransRef: claim.promptpayTransRef }
      : await checkSlip({ paymentId, userId, slipFile, amount: claim.amount, intentCreatedAt: claim.payment.createdAt });
    if ('response' in checked) return checked.response;

    stage = 'granting';
    const fulfilled = await fulfillPromptPayIntent({
      paymentId,
      userId,
      promptpayTransRef: checked.promptpayTransRef,
    });
    stage = 'done';

    if (session.user.email && session.user.name && fulfilled.status === 'fulfilled' && fulfilled.emailDetails) {
      const details = fulfilled.emailDetails;
      runInBackground(Promise.all([
        sendPaymentConfirmation({
          email: session.user.email,
          name: session.user.name,
          courseName: details.courseCount ? `${details.title} (ชุดคอร์ส)` : details.title,
          amount: Number(fulfilled.payment.amount),
          paymentId,
        }),
        sendEnrollmentEmail({
          email: session.user.email,
          name: session.user.name,
          courseName: details.courseCount ? `${details.title} (${details.courseCount} คอร์ส)` : details.title,
          courseSlug: details.firstCourseSlug,
        }),
      ]).catch((error) => logError(
        error instanceof Error ? error : new Error(String(error)),
        { action: 'commerce.promptpay.email_failed' },
      )));
    }

    return NextResponse.json({
      success: true,
      paymentId,
      enrolledCount: fulfilled.enrolledCount,
      alreadyFulfilled: fulfilled.status === 'already_fulfilled',
    });
  } catch (error) {
    if (attempt && stage === 'granting' && isDuplicateKeyError(error)) {
      logRefusal('duplicate_reference');
      await recordSlipRefusal({ ...attempt, reason: 'duplicate_reference' });
      await releasePromptPayIntent(attempt.paymentId);
      return NextResponse.json({ success: false, error: SLIP_ALREADY_SUBMITTED_ERROR }, { status: 400 });
    }
    if (error instanceof PromptPayIntentError) {
      logRefusal(error.code.toLowerCase());
      // These codes come after the owner check, so nobody can write notes on another buyer's payment.
      if (attempt && RECORDED_CLAIM_REFUSALS.has(error.code)) {
        await recordSlipRefusal({ ...attempt, reason: error.code.toLowerCase() });
      }
      const status = error.code === 'PAYMENT_INTENT_EXPIRED' ? 410
        : error.code === 'PAYMENT_OWNER_MISMATCH' ? 404
          : 409;
      return NextResponse.json({ success: false, error: error.code }, { status });
    }
    logError(error instanceof Error ? error : new Error(String(error)), {
      action: 'commerce.promptpay.verify_failed',
    });
    // The payment stays locked, in the owner's queue. A slip that passed can be finished by the buyer too.
    if (attempt && (stage === 'checking' || stage === 'granting')) {
      await recordSlipRefusal({ ...attempt, reason: stage === 'granting' ? 'grant_failed' : 'check_failed' });
    }
    return NextResponse.json({ error: 'Failed to verify slip' }, { status: 500 });
  }
}
