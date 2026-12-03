'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent, type RefObject } from 'react';
import { ChevronRight, CreditCard, QrCode, UploadCloud, X } from 'lucide-react';
import DialogShell from '@/components/ui/DialogShell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { formatCheckoutErrorMessage } from '@/lib/checkout-error-messages';
import OrderReviewSummary, { formatOrderAmount } from './OrderReviewSummary';
import type { OrderReview } from '@/lib/commerce/order-review';
import type { PaymentPresentation } from '@/lib/commerce/payment-presentation';
import { useLoad } from '@/lib/hooks/use-load';

export const CHECKOUT_CONTRACT = {
  reviewEndpoint: '/api/checkout/review',
  intentEndpoint: '/api/promptpay/intents',
  allowedSlipTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'] as readonly string[],
  maxSlipBytes: 5 * 1024 * 1024,
};

// PromptPay first: most learners pay from a Thai bank app. Each card says what happens next.
const PAYMENT_METHODS = [
  { id: 'promptpay', icon: QrCode, title: 'พร้อมเพย์ (PromptPay)', next: 'โอนผ่านแอปธนาคาร แล้วแนบสลิปให้ระบบตรวจ' },
  { id: 'stripe', icon: CreditCard, title: 'บัตรเครดิต / เดบิต', next: 'กรอกบัตรบนหน้าชำระเงินของ Stripe แล้วระบบพากลับมาที่นี่' },
] as const;

// Milliseconds left before a PromptPay attempt expires; zero or less once it has.
const msUntilExpiry = (expiresAt: string) => new Date(expiresAt).getTime() - Date.now();

type Intent = { paymentId: string; amount: number; itemTitle: string; expiresAt: string; promptpayQr?: string | null };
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
  const [error, setError] = useState<string | null>(null);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [presentation, setPresentation] = useState<PaymentPresentation | null>(null);
  const [expired, setExpired] = useState(false);
  const [slipFile, setSlipFile] = useState<File | null>(null);
  const [slipPreview, setSlipPreview] = useState<string | null>(null);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const busyRef = useRef(false);
  const reviewRequest = useRef(0);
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
      signal: controller.signal,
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
      const response = await fetch(resumeUrl, { cache: 'no-store', signal });
      const data = await response.json();
      const p: PaymentPresentation | undefined = data.presentation;
      if (!response.ok || p?.attempt?.id !== resumePaymentId || p.attempt.method !== 'promptpay'
        || p.target.type !== target.type || p.target.id !== target.id || !p.quote || !p.attempt.expiresAt) throw new Error();
      if (signal.aborted) return;
      setIntent({ paymentId: p.attempt.id, amount: Number(p.quote.amountDue), itemTitle: p.target.title || 'รายการเดิม', expiresAt: p.attempt.expiresAt });
      setExpired(msUntilExpiry(p.attempt.expiresAt) <= 0);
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
    if (!intent) return;
    const remaining = msUntilExpiry(intent.expiresAt);
    const timer = setTimeout(() => setExpired(true), Math.min(2_147_483_647, Math.max(0, remaining)));
    return () => clearTimeout(timer);
  }, [intent]);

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

  const startPayment = async (method: 'stripe' | 'promptpay' | 'free') => {
    if (busyRef.current || !review || intent || resumePaymentId) return;
    busyRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(method === 'stripe' ? endpoints.stripe : method === 'promptpay' ? CHECKOUT_CONTRACT.intentEndpoint : endpoints.enroll, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body,
          ...(method !== 'free' ? { expectedAmount: review.price.amountDue } : {}),
        }),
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
        setExpired(false);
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
        : 'การเชื่อมต่อขาดหาย ยังยืนยันผลรายการไม่ได้ อย่าชำระซ้ำ กรุณาดูประวัติการชำระเงิน');
    } finally {
      busyRef.current = false;
      setLoading(false);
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
      const response = await fetch(`${CHECKOUT_CONTRACT.intentEndpoint}?paymentId=${encodeURIComponent(intent.paymentId)}`, { cache: 'no-store' });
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
    if (busyRef.current || !intent || !slipFile || isUncertain || expired || msUntilExpiry(intent.expiresAt) <= 0) return;
    busyRef.current = true;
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
        setUncertain(response.status !== 400);
        setError(response.status === 400
          ? formatCheckoutErrorMessage(data.error, 'สลิปไม่ผ่านการตรวจสอบ กรุณาตรวจสอบสลิปเดิมและลองใหม่')
          : 'ผลการตรวจสอบยังไม่ยืนยัน อย่าชำระหรือส่งสลิปซ้ำ กรุณาตรวจสถานะอีกครั้ง');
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
    if (!CHECKOUT_CONTRACT.allowedSlipTypes.includes(file.type)) setSlipError('รองรับเฉพาะไฟล์ JPG, PNG, WEBP เท่านั้น');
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

  return (
    <DialogShell
      isOpen={open} onClose={close} returnFocusRef={returnFocusRef} size="wide"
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
              <p className="break-words font-medium">{intent.itemTitle}</p>
              <dl className="grid gap-3 text-sm tabular-nums [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-2 [&_dd]:min-w-0 [&_dd]:break-all">
                <div><dt>ยอดที่ระบบจะตรวจสอบ (THB)</dt><dd><strong>{formatOrderAmount(intent.amount)}</strong></dd></div>
                <div><dt>เลขอ้างอิง</dt><dd className="font-mono text-caption">{intent.paymentId}</dd></div>
                <div><dt>หมดเวลา</dt><dd>{new Date(intent.expiresAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })} (เวลาไทย)</dd></div>
              </dl>
              {expired ? <Alert><AlertTitle>รายการพร้อมเพย์หมดเวลาแล้ว</AlertTitle><AlertDescription>หากโอนเงินแล้วอย่าชำระซ้ำ กรุณาติดต่อพร้อมเลขอ้างอิงเพื่อตรวจสอบรายการ</AlertDescription></Alert> : null}
              {presentation ? <Alert><AlertTitle>{presentation.payment.heading}</AlertTitle><AlertDescription>{presentation.payment.description}</AlertDescription></Alert> : null}
              {verifying ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner aria-hidden="true" />
                  กำลังตรวจสอบสลิป กรุณารอผล อย่าชำระหรือส่งสลิปซ้ำ
                </p>
              ) : null}
              {!expired && !isUncertain ? (
                <>
                  {resumePaymentId ? null : intent.promptpayQr ? <figure className="flex flex-col items-center gap-2">
                    <Image src={intent.promptpayQr} alt={`QR พร้อมเพย์ ยอด ${formatOrderAmount(intent.amount)}`} width={240} height={240} unoptimized className="size-60 rounded-md bg-white" />
                    <figcaption className="text-center text-sm text-muted-foreground">สแกนด้วยแอปธนาคาร ยอดเงินใส่ไว้ให้แล้ว ถ้าจ่ายด้วยมือถือเครื่องนี้ ให้บันทึกรูปแล้วเปิดจากแอปธนาคาร</figcaption>
                    <Button asChild variant="outline" size="sm"><a href={intent.promptpayQr} download={`milerdev-promptpay-${intent.paymentId.slice(0, 8)}.png`}>บันทึกรูป QR</a></Button>
                  </figure> : <dl className="grid gap-2 text-sm [&_dd]:break-words">
                    <div><dt>ธนาคาร</dt><dd>{process.env.NEXT_PUBLIC_BANK_NAME || 'กสิกรไทย (KBank)'}</dd></div>
                    <div><dt>เลขบัญชี</dt><dd>{process.env.NEXT_PUBLIC_BANK_ACCOUNT || 'xxx-x-xxxxx-x'}</dd></div>
                    <div><dt>ชื่อบัญชี</dt><dd>{process.env.NEXT_PUBLIC_BANK_ACCOUNT_NAME || 'MilerDev'}</dd></div>
                  </dl>}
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
                        {intent.promptpayQr && !resumePaymentId ? 'ใช้สลิปที่แอปธนาคารออกให้หลังโอน ไม่ใช่รูป QR ด้านบน' : 'ใช้สลิปที่แอปธนาคารออกให้หลังโอน'} · JPG, PNG, WEBP ไม่เกิน 5MB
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
              <Button type="button" variant="outline" disabled={pending} onClick={checkAttempt}>ตรวจสถานะอีกครั้ง</Button>
              {(expired || isUncertain) ? <Button asChild variant="outline"><Link href="/contact">ติดต่อพร้อมเลขอ้างอิง</Link></Button> : null}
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
              {review?.action === 'unavailable' ? <Alert><AlertTitle>ยังไม่เปิดรับสมัคร</AlertTitle><AlertDescription>สินค้านี้ยังไม่พร้อมรับการลงทะเบียน กรุณากลับมาตรวจสอบภายหลัง</AlertDescription></Alert> : null}
              {review?.action === 'owned' ? <Button asChild><Link href="/dashboard">ไปการเรียนของฉัน</Link></Button> : null}
              {review?.action === 'pay' && !isUncertain ? <div className="flex flex-col gap-3" role="group" aria-label="ช่องทางชำระเงิน">
                {PAYMENT_METHODS.map((method) => (
                  <button
                    key={method.id}
                    type="button"
                    disabled={pending}
                    onClick={() => startPayment(method.id)}
                    className="flex w-full min-w-0 items-center gap-2.5 rounded-xl border bg-card p-3 text-left transition-colors hover:border-link hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 sm:gap-3 sm:p-4"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted sm:size-10"><method.icon className="size-5" aria-hidden="true" /></span>
                    {/* Words may break anywhere so a long name never sets a minimum width wider than a 320px screen. */}
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <span className="block font-semibold">{method.title}</span>
                      <span className="block text-sm text-muted-foreground">{method.next}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                ))}
              </div> : null}
              {review?.action === 'enroll-free' && !isUncertain ? <Button type="button" className="h-auto min-h-11 whitespace-normal py-3" disabled={pending} onClick={() => startPayment('free')}>ยืนยันลงทะเบียนเรียนฟรี</Button> : null}
              {busy ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner aria-hidden="true" />
                  กำลังดำเนินการ...
                </p>
              ) : null}
            </>
          )}
          {(intent || isUncertain || resumePaymentId) ? <Button asChild variant="outline"><Link href="/dashboard/payments">ดูประวัติการชำระเงิน</Link></Button> : null}
        </div>
      )}
    >
      <Button type="button" variant="outline" disabled={pending} onClick={close}>{intent ? 'ปิดและเก็บรายการไว้' : 'ยกเลิก'}</Button>
      {intent && (!resumePaymentId || resumeChecked) && !expired && !isUncertain ? <Button type="button" disabled={pending || !slipFile} aria-busy={verifying} onClick={verifySlip}>{verifying ? <><Spinner data-icon="inline-start" aria-hidden="true" />กำลังตรวจสอบสลิป...</> : 'ตรวจสอบและชำระเงิน'}</Button> : null}
    </DialogShell>
  );
}
