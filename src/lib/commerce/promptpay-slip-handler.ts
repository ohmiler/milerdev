import 'server-only';

import { NextResponse } from 'next/server';

import { auth } from '@/lib/auth';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import {
  sendEnrollmentEmail,
  sendPaymentConfirmation,
  sendVerifyingSlipAlert,
} from '@/lib/notifications/email';
import { logError, logEvent } from '@/lib/error-handler';
import { runAfterResponse } from '@/lib/runtime/background-task';
import { decimalToMinorUnits } from '@/lib/commerce/payment-fulfillment';
import {
  claimPromptPayIntent,
  fulfillPromptPayIntent,
  releasePromptPayIntent,
} from '@/lib/commerce/promptpay-fulfillment';
import { PromptPayIntentError } from '@/lib/commerce/promptpay-intent';
import { slipTimeProblem, slipTransferredAt, type SlipTimeProblem } from '@/lib/commerce/promptpay-slip-time';
import { matchesImageSignature } from '@/lib/media/image-signature';
import { checkRateLimit, rateLimits, rateLimitResponse } from '@/lib/security/rate-limit';

const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

// SlipOK error code: the slip's receiver is not the account bound to the branch.
const SLIPOK_WRONG_RECEIVER = 1014;
const WRONG_RECEIVER_ERROR = 'สลิปนี้ไม่ได้โอนเข้าบัญชีของ MilerDev กรุณาตรวจสอบบัญชีปลายทาง';

interface SlipReceiver {
  displayName?: unknown;
  name?: unknown;
  proxy?: { type?: unknown; value?: unknown } | null;
  account?: { type?: unknown; value?: unknown } | null;
}

const slipTimeErrors: Record<SlipTimeProblem, string> = {
  unknown_time: 'ไม่สามารถอ่านเวลาโอนจากสลิปได้ กรุณาลองใหม่หรือติดต่อทีมงาน',
  too_old: 'สลิปนี้โอนไว้นานก่อนสร้างรายการชำระเงิน กรุณาใช้สลิปของรายการนี้',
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

export async function handlePromptPaySlip(
  request: Request,
  targetType: 'course' | 'bundle',
) {
  let claimedPaymentId: string | null = null;
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const rateLimit = checkRateLimit(`slip:${session.user.id}`, rateLimits.sensitive);
    if (!rateLimit.success) return rateLimitResponse(rateLimit.resetTime);

    const formData = await request.formData();
    const slipFile = formData.get('slip');
    const paymentId = formData.get('paymentId');
    if (!(slipFile instanceof File) || typeof paymentId !== 'string' || !paymentId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    if (!allowedTypes.has(slipFile.type)) {
      return NextResponse.json({ error: 'รองรับเฉพาะไฟล์ JPG, PNG, WEBP เท่านั้น' }, { status: 400 });
    }
    if (slipFile.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'ไฟล์ต้องมีขนาดไม่เกิน 5MB' }, { status: 400 });
    }
    const headerBytes = new Uint8Array(await slipFile.slice(0, 12).arrayBuffer());
    if (!matchesImageSignature(headerBytes, slipFile.type)) {
      return NextResponse.json(
        { error: 'ไฟล์ที่อัปโหลดไม่ใช่รูปภาพที่ถูกต้อง กรุณาใช้ไฟล์ JPG, PNG หรือ WEBP' },
        { status: 400 },
      );
    }

    const claim = await claimPromptPayIntent({
      paymentId,
      userId: session.user.id,
      targetType,
    });
    if (claim.status === 'already_fulfilled') {
      return NextResponse.json({ success: true, paymentId, alreadyFulfilled: true });
    }
    claimedPaymentId = paymentId;

    const providerForm = new FormData();
    providerForm.append('files', slipFile);
    providerForm.append('amount', claim.amount.toString());
    // Required: with log=true SlipOK checks the receiver against the account bound to the
    // branch (error 1014) and rejects slips it has seen before. Without it, neither check runs.
    providerForm.append('log', 'true');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    let slipResult: {
      success?: boolean;
      code?: number;
      message?: string;
      data?: {
        code?: number;
        amount?: number;
        transRef?: string;
        transTimestamp?: string;
        transDate?: string;
        transTime?: string;
        receiver?: SlipReceiver;
      };
    };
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
      const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
      if (!response.ok || contentType.includes('text/html')) {
        throw new Error(`SLIPOK_HTTP_${response.status}`);
      }
      const parsedPayload = await response.json();
      if (!parsedPayload || typeof parsedPayload !== 'object') {
        throw new Error('SLIPOK_INVALID_PAYLOAD');
      }
      slipResult = parsedPayload as typeof slipResult;
    } catch (error) {
      const isTimeout = error instanceof DOMException && error.name === 'AbortError';
      if (isTimeout) {
        logEvent('commerce.promptpay.slip_timeout_verifying', 'warn');
        runAfterResponse(
          () => sendVerifyingSlipAlert({ paymentId, targetType }),
          'commerce.promptpay.verifying_alert_failed',
        );
      } else {
        logError(error, { action: 'commerce.promptpay.provider_failed' });
        await releasePromptPayIntent(paymentId);
      }
      return NextResponse.json({
        success: false,
        error: isTimeout
          ? 'การตรวจสอบใช้เวลานานเกินไป ระบบจะเก็บรายการไว้เพื่อตรวจสอบ'
          : 'ไม่สามารถเชื่อมต่อระบบตรวจสอบสลิปได้ กรุณาลองใหม่',
      }, { status: 503 });
    } finally {
      clearTimeout(timeout);
    }

    const slipAmount = slipResult.data?.amount;
    const promptpayTransRef = slipResult.data?.transRef;
    const expectedAmountMinor = typeof claim.amount === 'number' && Number.isFinite(claim.amount)
      ? decimalToMinorUnits(String(claim.amount))
      : null;
    const slipAmountMinor = typeof slipAmount === 'number' && Number.isFinite(slipAmount)
      ? decimalToMinorUnits(String(slipAmount))
      : null;
    const amountMismatch = expectedAmountMinor === null
      || slipAmountMinor === null
      || slipAmountMinor !== expectedAmountMinor;

    if (!slipResult.success || amountMismatch || !promptpayTransRef) {
      await releasePromptPayIntent(paymentId);
      const wrongReceiver = slipResult.code === SLIPOK_WRONG_RECEIVER || slipResult.data?.code === SLIPOK_WRONG_RECEIVER;
      return NextResponse.json({
        success: false,
        error: wrongReceiver
          ? WRONG_RECEIVER_ERROR
          : slipResult.success && amountMismatch
            ? 'ยอดเงินในสลิปไม่ตรงกับยอดที่ต้องชำระ กรุณาตรวจสอบสลิปหรือติดต่อทีมงาน'
            : slipResult.message || 'ไม่สามารถตรวจสอบสลิปได้ กรุณาลองใหม่',
      }, { status: 400 });
    }

    if (!matchesExpectedReceiver(slipResult.data?.receiver)) {
      await releasePromptPayIntent(paymentId);
      return NextResponse.json({ success: false, error: WRONG_RECEIVER_ERROR }, { status: 400 });
    }

    const timeProblem = slipTimeProblem(slipTransferredAt(slipResult.data), claim.payment.createdAt, new Date());
    if (timeProblem) {
      await releasePromptPayIntent(paymentId);
      return NextResponse.json({ success: false, error: slipTimeErrors[timeProblem] }, { status: 400 });
    }

    const fulfilled = await fulfillPromptPayIntent({
      paymentId,
      userId: session.user.id,
      promptpayTransRef,
    });
    claimedPaymentId = null;

    if (session.user.email && session.user.name && fulfilled.status === 'fulfilled' && fulfilled.emailDetails) {
      const details = fulfilled.emailDetails;
      const recipientEmail = session.user.email;
      const recipientName = session.user.name;
      const amount = Number(fulfilled.payment.amount);
      runAfterResponse(async () => {
        const [confirmationSent, enrollmentSent] = await Promise.all([
          sendPaymentConfirmation({
            email: recipientEmail,
            name: recipientName,
            courseName: details.courseCount ? `${details.title} (ชุดคอร์ส)` : details.title,
            amount,
            paymentId,
          }),
          sendEnrollmentEmail({
            email: recipientEmail,
            name: recipientName,
            courseName: details.courseCount ? `${details.title} (${details.courseCount} คอร์ส)` : details.title,
            courseSlug: details.firstCourseSlug,
          }),
        ]);
        if (!confirmationSent || !enrollmentSent) {
          logEvent('commerce.promptpay.email_delivery_incomplete', 'warn');
        }
      }, 'commerce.promptpay.email_failed');
    }

    return NextResponse.json({
      success: true,
      paymentId,
      enrolledCount: fulfilled.enrolledCount,
      alreadyFulfilled: fulfilled.status === 'already_fulfilled',
    });
  } catch (error) {
    if (claimedPaymentId && isDuplicateKeyError(error)) {
      await releasePromptPayIntent(claimedPaymentId);
      return NextResponse.json({ success: false, error: 'Duplicate slip reference' }, { status: 400 });
    }
    if (error instanceof PromptPayIntentError) {
      const status = error.code === 'PAYMENT_INTENT_EXPIRED' ? 410
        : error.code === 'PAYMENT_OWNER_MISMATCH' ? 404
          : 409;
      return NextResponse.json({ success: false, error: error.code }, { status });
    }
    logError(error instanceof Error ? error : new Error(String(error)), {
      action: 'commerce.promptpay.verify_failed',
    });
    return NextResponse.json({ error: 'Failed to verify slip' }, { status: 500 });
  }
}
