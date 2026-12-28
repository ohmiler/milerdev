'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent, type RefObject } from 'react';
import { ArrowLeft, Check, ChevronRight, Clock, Copy, CreditCard, QrCode, UploadCloud, X } from 'lucide-react';
import DialogShell from '@/components/ui/DialogShell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { formatCheckoutErrorMessage } from '@/lib/checkout-error-messages';
import { deadlineSignal } from '@/lib/deadline-signal';
import { CHECKOUT_CONTRACT, CHECKOUT_REQUEST_TIMEOUT_MS } from './checkout-contract';
import OrderReviewSummary, { formatOrderAmount } from './OrderReviewSummary';
import type { OrderReview } from '@/lib/commerce/order-review';
import type { PaymentPresentation } from '@/lib/commerce/payment-presentation';
import { useLoad } from '@/lib/hooks/use-load';

export { CHECKOUT_CONTRACT };

// PromptPay first: most learners pay from a Thai bank app. Each card says what happens next.
const PAYMENT_METHODS = [
  {
    id: 'promptpay',
    icon: QrCode,
    title: 'พร้อมเพย์ (PromptPay)',
    next: 'โอนผ่านแอปธนาคาร แล้วแนบสลิปให้ระบบตรวจ',
    meta: 'ไม่มีค่าธรรมเนียม · เปิดสิทธิ์ทันทีหลังตรวจสลิป',
  },
  {
    id: 'stripe',
    icon: CreditCard,
    title: 'บัตรเครดิต / เดบิต',
    next: 'กรอกบัตรบนหน้าชำระเงินของ Stripe แล้วระบบพากลับมาที่นี่',
    meta: 'ยืนยันอัตโนมัติ · เปิดสิทธิ์ทันทีหลังชำระสำเร็จ',
  },
] as const;

// Milliseconds left before a PromptPay attempt expires; zero or less once it has.
const msUntilExpiry = (expiresAt: string) => new Date(expiresAt).getTime() - Date.now();
const remainingSecondsUntil = (expiresAt: string) => Math.max(0, Math.ceil(msUntilExpiry(expiresAt) / 1000));

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

const EXPIRED_HEADING = 'รายการพร้อมเพย์หมดเวลาแล้ว';

// After these answers the payment is still waiting for a slip, so the buyer may send one again.
const SLIP_NOT_TAKEN_STATUSES = [400, 401, 413, 429];

function slipRefusalMessage(status: number, data: { error?: unknown; retryAfter?: unknown }): string {
  if (status === 429) {
    const minutes = Math.max(1, Math.ceil(Number(data.retryAfter) / 60) || 1);
    return `ส่งสลิปหลายครั้งเกินไป กรุณารออีก ${minutes} นาทีแล้วลองใหม่ ไม่ต้องโอนซ้ำ`;
  }
  return formatCheckoutErrorMessage(data.error, 'สลิปไม่ผ่านการตรวจสอบ กรุณาตรวจสอบสลิปเดิมและลองใหม่');
}

// On a phone the dialog is still scrolled down to the payment buttons when this appears above the QR.
// Kept outside the component so that it runs once, not on every tick of the countdown.
const showOnArrival = (notice: HTMLDivElement | null) => notice?.scrollIntoView?.({ block: 'nearest' });

type CopyField = 'amount' | 'reference' | 'account';
type PaymentMethodId = 'stripe' | 'promptpay' | 'free';

type Intent = {
  paymentId: string; amount: number; itemTitle: string; expiresAt: string; promptpayQr?: string | null;
  /** The server returned the attempt this buyer already had open instead of creating another. */
  resumed?: boolean;
};
type Props = {
  open: boolean;
  onClose: () => void;
  target: { type: 'course' | 'bundle'; id: string };
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onEnrolled: () => void;
  resumePaymentId?: string;
};

export default function CheckoutDialog({ open, onClose, target, returnFocusRef, onEnrolled, resumePaymentId }: Props) {
  const router = useRouter();
  const [resumeChecked, setResumeChecked] = useState(false);
  const [review, setReview] = useState<OrderReview | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingMethod, setPendingMethod] = useState<PaymentMethodId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [hasSubmittedSlip, setHasSubmittedSlip] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [presentation, setPresentation] = useState<PaymentPresentation | null>(null);
  const [expired, setExpired] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [copiedField, setCopiedField] = useState<CopyField | null>(null);
  const [slipFile, setSlipFile] = useState<File | null>(null);
  const [slipPreview, setSlipPreview] = useState<string | null>(null);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showResumeQr, setShowResumeQr] = useState(false);
  const busyRef = useRef(false);
  const reviewRequest = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const slipId = useId();
  const body = target.type === 'course' ? { courseId: target.id } : { bundleId: target.id };
  const endpoints = target.type === 'course'
    ? { stripe: '/api/stripe/checkout', slip: '/api/slip/verify', enroll: '/api/enroll' }
    : { stripe: '/api/stripe/bundle-checkout', slip: '/api/bundles/slip/verify', enroll: '/api/bundles/enroll' };

  useEffect(() => {
    if (!open || intent || resumePaymentId) return;
    const controller = new AbortController();
    const version = ++reviewRequest.current;
    // Every fresh opening revalidates product/ownership facts.
    fetch(CHECKOUT_CONTRACT.reviewEndpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(target.type === 'course' ? { courseId: target.id } : { bundleId: target.id }),
      signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS, controller.signal),
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok || !data.review) throw new Error(formatCheckoutErrorMessage(data.error, 'ยังตรวจสอบรายการไม่ได้'));
      if (!controller.signal.aborted && version === reviewRequest.current) setReview(data.review);
    }).catch((reason) => {
      if (!controller.signal.aborted && version === reviewRequest.current) {
        setError(reason instanceof Error ? formatCheckoutErrorMessage(reason.message, 'ยังตรวจสอบรายการไม่ได้') : 'ยังตรวจสอบรายการไม่ได้');
      }
    });
    return () => controller.abort();
  }, [open, intent, target.type, target.id, resumePaymentId]);

  // Reopening an earlier attempt asks the server for its current state first.
  const resumeUrl = `${CHECKOUT_CONTRACT.intentEndpoint}?paymentId=${encodeURIComponent(resumePaymentId ?? '')}`;
  const resumeCheck = useLoad(open && resumePaymentId ? `${resumeUrl}#${target.type}:${target.id}` : null, async (signal) => {
    if (!resumePaymentId) return;
    try {
      const response = await fetch(resumeUrl, { cache: 'no-store', signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS, signal) });
      const data = await response.json();
      const p: PaymentPresentation | undefined = data.presentation;
      if (!response.ok || p?.attempt?.id !== resumePaymentId || p.attempt.method !== 'promptpay'
        || p.target.type !== target.type || p.target.id !== target.id || !p.quote || !p.attempt.expiresAt) throw new Error();
      if (signal.aborted) return;
      const secondsLeft = remainingSecondsUntil(p.attempt.expiresAt);
      setRemainingSeconds(secondsLeft);
      setIntent({
        paymentId: p.attempt.id,
        amount: Number(p.quote.amountDue),
        itemTitle: p.target.title || 'รายการเดิม',
        expiresAt: p.attempt.expiresAt,
        promptpayQr: typeof data.promptpayQr === 'string' ? data.promptpayQr : null,
      });
      setShowResumeQr(false);
      setExpired(secondsLeft <= 0);
      setPresentation(p);
      setUncertain(!data.canSubmitSlip);
      setResumeChecked(true);
    } catch {
      if (signal.aborted) return;
      setUncertain(true);
      setError('ยังเปิดรายการเดิมไม่ได้ กรุณาตรวจสถานะในประวัติการชำระเงิน อย่าชำระซ้ำ');
    }
  });
  // Until the server answers, the earlier attempt counts as uncertain: no new payment and no slip.
  const isUncertain = uncertain || resumeCheck.loading;
  const busy = loading || resumeCheck.loading;

  const retryResume = () => {
    setError(null);
    void resumeCheck.reload();
  };

  useEffect(() => {
    if (!open || !intent || expired) return;
    const syncRemaining = () => {
      const secondsLeft = remainingSecondsUntil(intent.expiresAt);
      setRemainingSeconds(secondsLeft);
      if (secondsLeft <= 0) setExpired(true);
      return secondsLeft;
    };
    if (msUntilExpiry(intent.expiresAt) <= 0) {
      const timer = setTimeout(syncRemaining, 0);
      return () => clearTimeout(timer);
    }
    const interval = setInterval(() => {
      if (syncRemaining() <= 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [open, intent, expired]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Revokes each slip preview once it is replaced or the dialog unmounts.
  useEffect(() => {
    if (!slipPreview) return;
    return () => URL.revokeObjectURL(slipPreview);
  }, [slipPreview]);

  const close = () => {
    if (busyRef.current) return;
    if (!intent && !isUncertain) setError(null);
    reviewRequest.current += 1;
    setReview(null);
    setSlipFile(null);
    setSlipPreview(null);
    setDragActive(false);
    setShowResumeQr(false);
    setResumeChecked(false);
    onClose();
  };

  const refreshReview = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    if (!intent && !isUncertain) setError(null);
    reviewRequest.current += 1;
    setReview(null);
    try {
      const response = await fetch(CHECKOUT_CONTRACT.reviewEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS),
      });
      const data = await response.json();
      if (!response.ok || !data.review) {
        setError(formatCheckoutErrorMessage(data.error, 'ยังตรวจสอบรายการไม่ได้'));
        return;
      }
      setReview(data.review);
    } catch {
      setError('ไม่สามารถเชื่อมต่อได้ กรุณาตรวจสอบรายการอีกครั้ง');
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  };

  const startPayment = async (method: PaymentMethodId) => {
    if (busyRef.current || !review || intent || resumePaymentId) return;
    busyRef.current = true;
    setLoading(true);
    setPendingMethod(method);
    setError(null);
    try {
      const response = await fetch(method === 'stripe' ? endpoints.stripe : method === 'promptpay' ? CHECKOUT_CONTRACT.intentEndpoint : endpoints.enroll, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body,
          ...(method !== 'free' ? { expectedAmount: review.price.amountDue } : {}),
        }),
        // Running out of time proves nothing about the attempt, so the catch below treats it as uncertain.
        signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status >= 500 && method !== 'free') setUncertain(true);
        setReview(null);
        setError(formatCheckoutErrorMessage(data.error, 'ยังเริ่มรายการไม่ได้ กรุณาตรวจสอบรายการอีกครั้ง'));
        return;
      }
      if (method === 'free') {
        onEnrolled();
        onClose();
      } else if (method === 'stripe' && data.url) {
        window.location.assign(data.url);
      } else if (method === 'promptpay' && data.paymentId && typeof data.amount === 'number' && data.expiresAt) {
        const secondsLeft = remainingSecondsUntil(data.expiresAt);
        setRemainingSeconds(secondsLeft);
        setExpired(secondsLeft <= 0);
        setHasSubmittedSlip(false);
        setIntent(data);
      } else {
        setUncertain(true);
        setError('ยังยืนยันผลการเริ่มรายการไม่ได้ กรุณาดูประวัติการชำระเงินก่อนลองใหม่');
      }
    } catch {
      setReview(null);
      setUncertain(method !== 'free');
      setError(method === 'free'
        ? 'ยังยืนยันผลการลงทะเบียนไม่ได้ กรุณาตรวจสอบรายการอีกครั้งเพื่อดูสิทธิ์เรียนล่าสุด'
        : 'ระบบไม่ตอบกลับหรือการเชื่อมต่อขาดหาย ยังยืนยันผลรายการไม่ได้ อย่าชำระซ้ำ กรุณาดูประวัติการชำระเงิน');
    } finally {
      busyRef.current = false;
      setLoading(false);
      setPendingMethod(null);
    }
  };

  // A paid PromptPay attempt ends on its receipt, as a card payment does when Stripe sends the buyer back:
  // the receipt says the payment went through and leads into the first lesson.
  const finishPaidAttempt = (paymentId: string) => {
    onEnrolled();
    onClose();
    router.push(`/dashboard/payments/${encodeURIComponent(paymentId)}`);
  };

  const checkAttempt = async () => {
    if (!intent || busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    try {
      const response = await fetch(`${CHECKOUT_CONTRACT.intentEndpoint}?paymentId=${encodeURIComponent(intent.paymentId)}`, {
        cache: 'no-store', signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS),
      });
      const data = await response.json();
      if (!response.ok || !data.presentation) throw new Error();
      setPresentation(data.presentation);
      setUncertain(!data.canSubmitSlip);
      setError(null);
      if (data.presentation.payment.state === 'completed-ready') finishPaidAttempt(intent.paymentId);
    } catch {
      setUncertain(true);
      setError('ยังตรวจสอบสถานะไม่ได้ อย่าชำระซ้ำ กรุณาตรวจสถานะอีกครั้งหรือติดต่อพร้อมเลขอ้างอิง');
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  };

  const verifySlip = async () => {
    if (busyRef.current || !intent || isUncertain) return;
    if (!slipFile) {
      // On a phone the QR pushes the upload box off the screen while this button stays in view, so take the buyer to it.
      setSlipError((current) => current ?? 'แนบรูปสลิปก่อน แล้วกดตรวจสอบอีกครั้ง');
      fileRef.current?.focus();
      fileRef.current?.parentElement?.scrollIntoView?.({ block: 'center' });
      return;
    }
    busyRef.current = true;
    setHasSubmittedSlip(true);
    setVerifying(true);
    setError(null);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 40_000);
    try {
      const form = new FormData();
      form.append('slip', slipFile);
      form.append('paymentId', intent.paymentId);
      const response = await fetch(endpoints.slip, { method: 'POST', body: form, signal: controller.signal });
      const data = await response.json();
      if (response.ok && data.success) {
        setUncertain(true);
        setSlipFile(null);
        setSlipPreview(null);
        const statusResponse = await fetch(`${CHECKOUT_CONTRACT.intentEndpoint}?paymentId=${encodeURIComponent(intent.paymentId)}`, { cache: 'no-store', signal: controller.signal });
        const status = await statusResponse.json();
        if (!statusResponse.ok || !status.presentation) throw new Error('Status unavailable');
        setPresentation(status.presentation);
        if (status.presentation.payment.state === 'completed-ready') finishPaidAttempt(intent.paymentId);
      } else {
        // Only a definite rejection permits resubmitting the same proof/attempt.
        const notTaken = SLIP_NOT_TAKEN_STATUSES.includes(response.status);
        const unconfirmed = 'ผลการตรวจสอบยังไม่ยืนยัน อย่าชำระหรือส่งสลิปซ้ำ กรุณาตรวจสถานะอีกครั้ง';
        setUncertain(!notTaken);
        setError(notTaken
          ? slipRefusalMessage(response.status, data)
          : response.status === 410 ? formatCheckoutErrorMessage(data.error, unconfirmed) : unconfirmed);
      }
    } catch {
      setUncertain(true);
      setError('การตรวจสอบใช้เวลานานหรือการเชื่อมต่อขาดหาย อย่าชำระหรือส่งสลิปซ้ำ กรุณาตรวจสถานะอีกครั้ง');
    } finally {
      clearTimeout(timeout);
      busyRef.current = false;
      setVerifying(false);
    }
  };

  const selectSlip = (file?: File) => {
    if (busyRef.current) return;
    setSlipFile(null);
    setSlipPreview(null);
    setSlipError(null);
    if (!file) return;
    if (file.type === 'application/pdf') setSlipError('แนบไฟล์ PDF ไม่ได้ ให้แคปหน้าจอสลิปแล้วแนบเป็นรูปแทน');
    else if (!CHECKOUT_CONTRACT.allowedSlipTypes.includes(file.type)) setSlipError('รองรับเฉพาะไฟล์ JPG, PNG, WEBP เท่านั้น');
    else if (file.size > CHECKOUT_CONTRACT.maxSlipBytes) setSlipError('ไฟล์ต้องมีขนาดไม่เกิน 5MB');
    else {
      setSlipFile(file);
      setSlipPreview(URL.createObjectURL(file));
    }
  };
  const handleSlipDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!pending) setDragActive(true);
  };

  const handleSlipDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
  };

  const handleSlipDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (pending) return;
    selectSlip(event.dataTransfer.files?.[0]);
  };

  const handleSlipPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (pending) return;
    const pastedImage = Array.from(event.clipboardData.files).find((file) => file.type.startsWith('image/'));
    if (pastedImage) {
      event.preventDefault();
      selectSlip(pastedImage);
    }
  };
  const pending = busy || verifying;
  const isExpired = expired;
  // Not while a slip is being checked or after the server took it: the notice asks for a slip.
  const showExpiredNotice = isExpired && !verifying && (!presentation || presentation.payment.state === 'pending');
  const showRecoveryActions = verifying || isUncertain || isExpired || hasSubmittedSlip;
  const canChangeMethod = Boolean(intent) && !resumePaymentId && !verifying && !isUncertain && !slipFile && !isExpired && !hasSubmittedSlip && !busy;
  const bankName = process.env.NEXT_PUBLIC_BANK_NAME?.trim() || 'กสิกรไทย (KBank)';
  const rawBankAccount = process.env.NEXT_PUBLIC_BANK_ACCOUNT?.trim() || '';
  const bankAccount = rawBankAccount && !/^x+(?:-x+)*$/i.test(rawBankAccount) ? rawBankAccount : null;
  const bankAccountName = process.env.NEXT_PUBLIC_BANK_ACCOUNT_NAME?.trim() || 'MilerDev';

  const copyValue = async (field: CopyField, value: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedField(field);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard access can be blocked in restricted browser contexts; fail silently.
    }
  };

  const changePaymentMethod = () => {
    if (!canChangeMethod || busyRef.current) return;
    reviewRequest.current += 1;
    setIntent(null);
    setPresentation(null);
    setReview(null);
    setError(null);
    setSlipError(null);
    setExpired(false);
    setHasSubmittedSlip(false);
    setCopiedField(null);
  };

  const contactSupportHref = intent
    ? `/contact?subject=${encodeURIComponent('การชำระเงิน')}&ref=${encodeURIComponent(intent.paymentId)}`
    : `/contact?subject=${encodeURIComponent('การชำระเงิน')}`;

  return (
    <DialogShell
      isOpen={open} onClose={close} returnFocusRef={returnFocusRef} size="wide" stickyFooter
      bodySurface={intent ? 'muted' : 'plain'}
      title={resumePaymentId ? 'แนบสลิปในรายการเดิม' : intent ? 'โอนเงินและแนบสลิป' : review?.action === 'enroll-free' ? 'ลงทะเบียนเรียนฟรี' : review?.action === 'owned' ? 'คุณมีสิทธิ์เรียนแล้ว' : 'เลือกช่องทางชำระเงิน'}
      description={intent ? 'ใช้รายการและยอดนี้ในการตรวจสอบสลิป หากโอนแล้วอย่าชำระซ้ำ' : review?.action === 'enroll-free' ? 'ตรวจรายการ แล้วกดยืนยันเพื่อเริ่มเรียน' : review?.action === 'owned' ? 'เรียนต่อได้จากหน้าการเรียนของฉัน' : 'ตรวจรายการและยอดชำระ แล้วเลือกวิธีที่สะดวก'}
      body={(
        <div className="flex min-w-0 flex-col gap-4" aria-busy={pending}>
          {error ? <Alert variant="destructive"><AlertTitle>ยังดำเนินการไม่สำเร็จ</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
          {resumePaymentId && !resumeChecked ? (
            <>
              {error ? (
                <p role="status" className="text-sm text-muted-foreground">ยังไม่พร้อมเปิดรายการเดิม</p>
              ) : (
                <div role="status" className="grid gap-3">
                  <span className="sr-only">กำลังตรวจสอบรายการเดิม</span>
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-24 w-full rounded-xl" />
                </div>
              )}
              {error ? <Button type="button" variant="outline" disabled={busy} onClick={retryResume}>ตรวจสอบรายการเดิมอีกครั้ง</Button> : null}
            </>
          ) : intent ? (
            <>
              {intent.resumed && !isExpired && !isUncertain && !presentation ? (
                <Alert ref={showOnArrival}>
                  <AlertTitle>คุณมีรายการนี้ค้างอยู่</AlertTitle>
                  <AlertDescription>ถ้าโอนเงินแล้ว ให้แนบสลิปด้านล่างได้เลย อย่าโอนซ้ำ ถ้ายังไม่ได้โอน ใช้รายการนี้ต่อได้</AlertDescription>
                </Alert>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 flex-1 break-words font-medium">{intent.itemTitle}</p>
                {canChangeMethod ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-auto min-h-9 shrink-0 gap-1.5 px-2.5 text-caption text-muted-foreground hover:text-foreground"
                    onClick={changePaymentMethod}
                  >
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                    เปลี่ยนวิธีชำระเงิน
                  </Button>
                ) : null}
              </div>
              <dl className="grid gap-3 text-sm tabular-nums [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:justify-between [&>div]:gap-2 [&_dd]:min-w-0 [&_dd]:break-all">
                <div>
                  <dt className="text-muted-foreground">ยอดที่ระบบจะตรวจสอบ (THB)</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <strong className="text-base font-semibold">{formatOrderAmount(intent.amount)}</strong>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="คัดลอกยอดเงิน"
                      className="h-8 gap-1.5 px-2.5 text-caption"
                      onClick={() => void copyValue('amount', intent.amount.toFixed(2))}
                    >
                      {copiedField === 'amount' ? <Check className="size-3.5 text-success" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                      <span>{copiedField === 'amount' ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                    </Button>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">เลขอ้างอิง</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-caption">{intent.paymentId}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="คัดลอกเลขอ้างอิง"
                      className="h-8 gap-1.5 px-2.5 text-caption"
                      onClick={() => void copyValue('reference', intent.paymentId)}
                    >
                      {copiedField === 'reference' ? <Check className="size-3.5 text-success" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                      <span>{copiedField === 'reference' ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                    </Button>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">เวลาที่เหลือ</dt>
                  <dd className="flex items-center gap-1.5">
                    <Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span
                      data-slot="promptpay-countdown"
                      className={cn(
                        'font-mono font-semibold tabular-nums',
                        isExpired || remainingSeconds <= 120 ? 'text-destructive' : 'text-foreground',
                      )}
                    >
                      {isExpired ? '00:00' : formatCountdown(remainingSeconds)}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">หมดเวลา</dt>
                  <dd>{new Date(intent.expiresAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })} (เวลาไทย)</dd>
                </div>
              </dl>
              <span className="sr-only" role="status" aria-live="polite">
                {copiedField === 'amount' ? 'คัดลอกยอดเงินแล้ว' : copiedField === 'reference' ? 'คัดลอกเลขอ้างอิงแล้ว' : copiedField === 'account' ? 'คัดลอกเลขบัญชีแล้ว' : ''}
              </span>
              {showExpiredNotice ? <Alert><AlertTitle>{EXPIRED_HEADING}</AlertTitle><AlertDescription>{isUncertain
                ? 'หากโอนเงินแล้วอย่าชำระซ้ำ กรุณาติดต่อพร้อมเลขอ้างอิงเพื่อตรวจสอบรายการ'
                : `หากโอนเงินแล้ว แนบสลิปด้านล่างได้เลย อย่าโอนซ้ำ หากยังไม่ได้โอน อย่าใช้ QR เดิม ให้${resumePaymentId ? 'เริ่มรายการใหม่จากหน้าสินค้า' : 'โหลดหน้านี้ใหม่แล้วเริ่มรายการใหม่'}`}</AlertDescription></Alert> : null}
              {presentation && !(showExpiredNotice && presentation.payment.heading === EXPIRED_HEADING) ? <Alert><AlertTitle>{presentation.payment.heading}</AlertTitle><AlertDescription>{presentation.payment.description}</AlertDescription></Alert> : null}
              {verifying ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner aria-hidden="true" />
                  กำลังตรวจสอบสลิป กรุณารอผล อย่าชำระหรือส่งสลิปซ้ำ
                </p>
              ) : null}
              {!isUncertain ? (
                <>
                  {isExpired ? null : resumePaymentId ? (
                    intent.promptpayQr ? (
                      <div className="flex flex-col gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="self-start"
                          aria-expanded={showResumeQr}
                          onClick={() => setShowResumeQr((visible) => !visible)}
                        >
                          <QrCode data-icon="inline-start" aria-hidden="true" />
                          {showResumeQr ? 'ซ่อน QR พร้อมเพย์ของรายการนี้' : 'ยังไม่ได้โอนเงิน? ดู QR พร้อมเพย์ของรายการเดิมนี้'}
                        </Button>
                        {showResumeQr ? (
                          <figure className="flex flex-col items-center gap-2 rounded-xl border bg-background p-3">
                            <Image src={intent.promptpayQr} alt={`QR พร้อมเพย์ ยอด ${formatOrderAmount(intent.amount)}`} width={240} height={240} unoptimized className="aspect-square h-auto w-full max-w-60 rounded-md bg-white p-2 shadow-sm ring-1 ring-border" />
                            <figcaption className="text-center text-sm text-muted-foreground">หากโอนเงินแล้วให้ข้ามไปแนบสลิปด้านล่าง อย่าโอนซ้ำ</figcaption>
                            <Button asChild variant="outline" size="sm"><a href={intent.promptpayQr} download={`milerdev-promptpay-${intent.paymentId.slice(0, 8)}.png`}>บันทึกรูป QR</a></Button>
                          </figure>
                        ) : null}
                      </div>
                    ) : null
                  ) : intent.promptpayQr ? <figure className="flex flex-col items-center gap-2">
                    <Image src={intent.promptpayQr} alt={`QR พร้อมเพย์ ยอด ${formatOrderAmount(intent.amount)}`} width={240} height={240} unoptimized className="aspect-square h-auto w-full max-w-60 rounded-md bg-white p-2 shadow-sm ring-1 ring-border" />
                    <figcaption className="text-center text-sm text-muted-foreground">สแกนด้วยแอปธนาคาร ยอดเงินใส่ไว้ให้แล้ว ถ้าจ่ายด้วยมือถือเครื่องนี้ ให้บันทึกรูปแล้วเปิดจากแอปธนาคาร</figcaption>
                    <Button asChild variant="outline" size="sm"><a href={intent.promptpayQr} download={`milerdev-promptpay-${intent.paymentId.slice(0, 8)}.png`}>บันทึกรูป QR</a></Button>
                  </figure> : bankAccount ? <dl className="grid gap-2.5 rounded-xl border bg-background p-3 text-sm tabular-nums [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:justify-between [&>div]:gap-2 [&_dd]:break-words">
                    <div><dt className="text-muted-foreground">ธนาคาร</dt><dd>{bankName}</dd></div>
                    <div>
                      <dt className="text-muted-foreground">เลขบัญชี</dt>
                      <dd className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-medium">{bankAccount}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label="คัดลอกเลขบัญชี"
                          className="h-8 gap-1.5 px-2.5 text-caption"
                          onClick={() => void copyValue('account', bankAccount)}
                        >
                          {copiedField === 'account' ? <Check className="size-3.5 text-success" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                          <span>{copiedField === 'account' ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                        </Button>
                      </dd>
                    </div>
                    <div><dt className="text-muted-foreground">ชื่อบัญชี</dt><dd>{bankAccountName}</dd></div>
                  </dl> : (
                    <Alert variant="destructive">
                      <AlertTitle>ยังไม่พร้อมแสดงรายละเอียดโอนพร้อมเพย์</AlertTitle>
                      <AlertDescription>
                        ระบบยังไม่พบ QR พร้อมเพย์หรือเลขบัญชีรับโอน กรุณาเปลี่ยนไปชำระด้วยบัตรเครดิต / เดบิต หรือติดต่อทีมพร้อมเลขอ้างอิงด้านบน
                      </AlertDescription>
                    </Alert>
                  )}
                  <p className="text-sm text-muted-foreground">แนบเฉพาะสลิปของรายการนี้ สลิปมีข้อมูลส่วนบุคคลและจะส่งให้ผู้ให้บริการตรวจสอบการโอนเงิน กรุณาอย่าส่งเอกสารอื่นหรือข้อมูลที่ไม่เกี่ยวข้อง</p>
                  <Field data-invalid={Boolean(slipError) || undefined}>
                    <FieldLabel htmlFor={slipId}>แนบสลิปการโอนเงิน</FieldLabel>
                    <div
                      onClick={() => { if (!pending) fileRef.current?.click(); }}
                      onDragOver={handleSlipDragOver}
                      onDragLeave={handleSlipDragLeave}
                      onDrop={handleSlipDrop}
                      onPaste={handleSlipPaste}
                      className={cn(
                        'group relative flex min-w-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-background px-4 py-5 text-center transition-colors hover:border-link/60 hover:bg-secondary/30 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
                        dragActive && 'border-link bg-secondary/40',
                        slipError && 'border-destructive bg-destructive-muted/50',
                        pending && 'pointer-events-none opacity-50',
                      )}
                    >
                      <UploadCloud className="size-6 text-link transition-transform group-hover:-translate-y-0.5 motion-reduce:transform-none" aria-hidden="true" />
                      <span className="min-w-0 max-w-full text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                        {slipFile ? `เปลี่ยนรูปสลิป (${slipFile.name})` : 'แตะเพื่อเลือกรูปสลิป หรือลากไฟล์มาวาง'}
                      </span>
                      <span id={`${slipId}-hint`} className="text-caption text-muted-foreground">
                        {intent.promptpayQr && !isExpired && (!resumePaymentId || showResumeQr) ? 'ใช้สลิปที่แอปธนาคารออกให้หลังโอน ไม่ใช่รูป QR ด้านบน' : 'ใช้สลิปที่แอปธนาคารออกให้หลังโอน'} · JPG, PNG, WEBP ไม่เกิน 5MB · ถ้าสลิปเป็น PDF ให้แคปหน้าจอแล้วแนบเป็นรูป
                      </span>
                      <input
                        ref={fileRef}
                        id={slipId}
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        disabled={pending}
                        className="sr-only"
                        aria-invalid={Boolean(slipError) || undefined}
                        aria-describedby={slipError ? `${slipId}-hint ${slipId}-error` : `${slipId}-hint`}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) => selectSlip(event.target.files?.[0])}
                      />
                    </div>
                    {slipError ? <FieldError id={`${slipId}-error`}>{slipError}</FieldError> : null}
                  </Field>
                  {slipFile && slipPreview ? <div className="relative rounded-xl border bg-background p-2">
                    <Image src={slipPreview} alt="สลิปที่เลือก" width={720} height={900} unoptimized className="h-auto max-h-64 w-full object-contain" />
                    <Button type="button" variant="outline" size="icon" disabled={pending} className="absolute top-2 right-2 bg-background/90" aria-label="ลบรูปสลิปที่เลือก" onClick={() => { selectSlip(); if (fileRef.current) fileRef.current.value = ''; }}><X data-icon="inline-start" aria-hidden="true" /></Button>
                  </div> : null}
                </>
              ) : null}
              {showRecoveryActions ? (
                <Button type="button" variant="outline" disabled={pending} onClick={checkAttempt}>ตรวจสถานะอีกครั้ง</Button>
              ) : null}
              {(isExpired || isUncertain || (hasSubmittedSlip && error)) ? <Button asChild variant="outline"><Link href={contactSupportHref}>ติดต่อพร้อมเลขอ้างอิง</Link></Button> : null}
            </>
          ) : (
            <>
              {review ? <OrderReviewSummary review={review} /> : !error ? (
                <div role="status" className="grid gap-3">
                  <span className="sr-only">กำลังตรวจสอบรายการ...</span>
                  <div className="grid gap-2.5 rounded-xl border bg-background p-4">
                    <Skeleton className="h-5 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="mt-2 h-8 w-32" />
                  </div>
                  <div className="grid gap-2.5">
                    <Skeleton className="h-18 w-full rounded-xl" />
                    <Skeleton className="h-18 w-full rounded-xl" />
                  </div>
                </div>
              ) : null}
              {!review && error && !isUncertain ? <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal py-3" disabled={pending} onClick={() => refreshReview()}>ตรวจสอบรายการอีกครั้ง</Button> : null}
              {review?.action === 'unavailable' ? <Alert><AlertTitle>ยังไม่เปิดให้ลงทะเบียนเรียน</AlertTitle><AlertDescription>สินค้านี้ยังไม่พร้อมรับการลงทะเบียน กรุณากลับมาตรวจสอบภายหลัง</AlertDescription></Alert> : null}
              {review?.action === 'owned' ? <Button asChild><Link href="/dashboard">ไปการเรียนของฉัน</Link></Button> : null}
              {review?.action === 'pay' && !isUncertain ? (
                <div className="flex flex-col gap-3" role="group" aria-label="ช่องทางชำระเงิน">
                  <p className="text-caption font-semibold text-muted-foreground">
                    เลือกวิธีชำระเงิน
                  </p>
                  {PAYMENT_METHODS.map((method) => {
                    const isMethodLoading = pendingMethod === method.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        disabled={pending}
                        aria-busy={isMethodLoading}
                        onClick={() => startPayment(method.id)}
                        className="flex w-full min-w-0 items-start gap-3 rounded-xl border border-border bg-card p-3.5 text-left shadow-[var(--shadow-sm)] transition-[border-color,background-color,box-shadow] hover:border-link hover:bg-muted/40 hover:shadow-[var(--academy-shadow-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 sm:items-center sm:p-4"
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground"><method.icon className="size-5" aria-hidden="true" /></span>
                        {/* Words may break anywhere so a long name never sets a minimum width wider than a 320px screen. */}
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                          <span className="block font-semibold text-foreground">{method.title}</span>
                          <span className="mt-0.5 block text-sm leading-6 text-muted-foreground">{method.next}</span>
                          <span className="mt-1 block text-caption font-medium text-link">{method.meta}</span>
                        </span>
                        {isMethodLoading ? (
                          <Spinner className="mt-1 size-4 shrink-0 sm:mt-0" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground sm:mt-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              {review?.action === 'enroll-free' && !isUncertain ? (
                <Button type="button" className="h-auto min-h-11 whitespace-normal py-3" disabled={pending} aria-busy={pendingMethod === 'free'} onClick={() => startPayment('free')}>
                  {pendingMethod === 'free' ? <><Spinner data-icon="inline-start" aria-hidden="true" />กำลังลงทะเบียน...</> : 'ยืนยันลงทะเบียนเรียนฟรี'}
                </Button>
              ) : null}
              {busy ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner aria-hidden="true" />
                  {pendingMethod === 'promptpay' ? 'กำลังสร้างรายการพร้อมเพย์...' : pendingMethod === 'stripe' ? 'กำลังเปิดหน้าชำระเงินของ Stripe...' : 'กำลังดำเนินการ...'}
                </p>
              ) : null}
            </>
          )}
          {(isUncertain || (Boolean(intent) && showRecoveryActions)) ? <Button asChild variant="outline"><Link href="/dashboard/payments">ดูประวัติการชำระเงิน</Link></Button> : null}
        </div>
      )}
    >
      <Button type="button" variant="outline" disabled={pending} onClick={close}>{intent ? 'ปิดและเก็บรายการไว้' : 'ยกเลิก'}</Button>
      {intent && (!resumePaymentId || resumeChecked) && !isUncertain ? <Button type="button" disabled={pending} aria-busy={verifying} onClick={verifySlip}>{verifying ? <><Spinner data-icon="inline-start" aria-hidden="true" />กำลังตรวจสอบสลิป...</> : 'ตรวจสอบสลิปและยืนยัน'}</Button> : null}
    </DialogShell>
  );
}
