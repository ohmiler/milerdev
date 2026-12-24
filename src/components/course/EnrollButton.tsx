'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/auth-client';
import { CircleAlert, PlayCircle, RefreshCw } from 'lucide-react';
import { CHECKOUT_CONTRACT, CHECKOUT_REQUEST_TIMEOUT_MS } from '@/components/checkout/checkout-contract';
import { rememberBuyIntent, takeBuyIntent } from '@/components/checkout/buy-intent';
import Modal from '@/components/ui/Modal';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { deadlineSignal } from '@/lib/deadline-signal';
import type { CourseLearning } from '@/lib/learning/dashboard';

const CheckoutDialog = dynamic(() => import('@/components/checkout/CheckoutDialog'), {
  ssr: false,
});

interface EnrollButtonProps {
  courseId: string;
  courseSlug: string;
  price: number;
  // The learner's progress comes with the answer when they are enrolled, for the course page.
  onEnrollmentChange?: (enrolled: boolean, learning?: CourseLearning | null) => void;
  // The course page's purchase card uses the large button.
  size?: 'default' | 'lg';
}

const thbFormatter = new Intl.NumberFormat('th-TH', {
  style: 'currency',
  currency: 'THB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export const COURSE_PAYMENT_CONTRACT = {
  ...CHECKOUT_CONTRACT,
  enrollEndpoint: '/api/enroll', stripeEndpoint: '/api/stripe/checkout',
  slipEndpoint: '/api/slip/verify',
  slipFields: { file: 'slip', paymentId: 'paymentId' },
} as const;

type EnrollmentAnswer =
  | { key: string; state: 'resolved'; enrolled: boolean }
  | { key: string; state: 'error' };

export default function EnrollButton({ courseId, courseSlug, price, onEnrollmentChange, size = 'default' }: EnrollButtonProps) {
  const router = useRouter();
  const sessionResult = useSession();
  const session = sessionResult?.data;
  const status = sessionResult?.status ?? 'unauthenticated';
  const sessionUserId = session?.user.id;
  // The learner and course an enrollment answer belongs to; signed out, there is nothing to check.
  const checkKey = sessionUserId ? `${sessionUserId}:${courseId}` : null;
  const [answer, setAnswer] = useState<EnrollmentAnswer | null>(null);
  const [checkNonce, setCheckNonce] = useState(0);
  const [open, setOpen] = useState(false);
  const [hasOpenedCheckout, setHasOpenedCheckout] = useState(false);
  const openCheckout = useCallback(() => {
    setHasOpenedCheckout(true);
    setOpen(true);
  }, []);
  const [checkoutUserId, setCheckoutUserId] = useState<string | undefined>(sessionUserId);
  // Keep an open CheckoutDialog mounted across transient session flickers; reset when a different user signs in.
  if (sessionUserId && sessionUserId !== checkoutUserId) {
    setCheckoutUserId(sessionUserId);
  } else if (!open && !sessionUserId && checkoutUserId !== undefined) {
    setCheckoutUserId(undefined);
  }

  const currentAnswer = checkKey !== null && answer?.key === checkKey ? answer : null;
  const checking = status === 'loading' || (checkKey !== null && currentAnswer === null);
  const checkFailed = currentAnswer?.state === 'error';
  const enrolled = currentAnswer?.state === 'resolved' && currentAnswer.enrolled;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const updateEnrolled = useCallback((key: string, value: boolean, learning: CourseLearning | null = null) => {
    setAnswer({ key, state: 'resolved', enrolled: value });
    onEnrollmentChange?.(value, learning);
  }, [onEnrollmentChange]);

  useEffect(() => {
    if (status === 'loading') return;
    if (!checkKey) {
      onEnrollmentChange?.(false, null);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/enrollments/check?courseId=${encodeURIComponent(courseId)}`, {
      signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS, controller.signal),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Enrollment check failed (${response.status})`);
        return response.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        const isEnrolled = data.enrolled === true;
        updateEnrolled(checkKey, isEnrolled, data.learning ?? null);
        // Back from signing in after pressing buy: open the order review instead of asking for a second press.
        if (takeBuyIntent({ type: 'course', id: courseId }) && !isEnrolled && price > 0) openCheckout();
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setAnswer({ key: checkKey, state: 'error' });
        }
      });
    return () => controller.abort();
  }, [checkKey, checkNonce, status, courseId, price, onEnrollmentChange, openCheckout, updateEnrolled]);

  const retryEnrollmentCheck = () => {
    setAnswer(null);
    setCheckNonce((nonce) => nonce + 1);
  };

  const markEnrolled = () => {
    if (checkKey) updateEnrolled(checkKey, true);
  };

  const handleEnroll = async () => {
    if (!session) {
      if (price > 0) rememberBuyIntent({ type: 'course', id: courseId });
      router.push(`/login?callbackUrl=/courses/${courseSlug}`);
      return;
    }
    if (price > 0) {
      openCheckout();
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(COURSE_PAYMENT_CONTRACT.enrollEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ courseId }),
        signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS),
      });
      const data = await response.json();
      if (response.ok) markEnrolled();
      else setError(data.error || 'ไม่สามารถลงทะเบียนเรียนได้ กรุณาลองใหม่');
    } catch {
      setError('ไม่สามารถเชื่อมต่อได้ กรุณาลองใหม่');
    } finally { setLoading(false); }
  };

  return (
    <>
      {checkFailed ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertTitle>ยังตรวจสอบสิทธิ์เรียนไม่ได้</AlertTitle>
            <AlertDescription>กรุณาลองตรวจสอบใหม่อีกครั้งก่อนดำเนินการ เพื่อป้องกันการชำระซ้ำ</AlertDescription>
          </Alert>
          <Button ref={triggerRef} type="button" variant="outline" size={size} className="w-full" onClick={retryEnrollmentCheck}>
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
            ตรวจสอบสิทธิ์อีกครั้ง
          </Button>
        </div>
      ) : (
        <Button ref={triggerRef} type="button" size={size} className="w-full tabular-nums" disabled={checking || loading} aria-busy={checking || loading} onClick={enrolled ? () => router.push(`/courses/${courseSlug}/learn`) : handleEnroll}>
          {checking || loading ? <Spinner data-icon="inline-start" aria-hidden="true" /> : enrolled ? <PlayCircle data-icon="inline-start" aria-hidden="true" /> : null}
          {checking ? 'กำลังตรวจสอบ…' : loading ? 'กำลังดำเนินการ…' : enrolled ? 'เข้าเรียน' : price === 0 ? 'ลงทะเบียนเรียนฟรี' : `ซื้อคอร์สนี้ ${thbFormatter.format(price)}`}
        </Button>
      )}
      {open || hasOpenedCheckout ? (
        <CheckoutDialog key={`${checkoutUserId ?? 'guest'}:${courseId}`} open={open} onClose={() => setOpen(false)} target={{ type: 'course', id: courseId }} returnFocusRef={triggerRef} onEnrolled={markEnrolled} />
      ) : null}
      <Modal isOpen={Boolean(error)} onClose={() => setError(null)} returnFocusRef={triggerRef} type="error" title="เกิดข้อผิดพลาด">{error}</Modal>
    </>
  );
}
