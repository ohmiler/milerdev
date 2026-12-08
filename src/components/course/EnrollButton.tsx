'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/auth-client';
import { PlayCircle } from 'lucide-react';
import CheckoutDialog, { CHECKOUT_CONTRACT } from '@/components/checkout/CheckoutDialog';
import { rememberBuyIntent, takeBuyIntent } from '@/components/checkout/buy-intent';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { CourseLearning } from '@/lib/learning/dashboard';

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

export default function EnrollButton({ courseId, courseSlug, price, onEnrollmentChange, size = 'default' }: EnrollButtonProps) {
  const router = useRouter();
  const sessionResult = useSession();
  const session = sessionResult?.data;
  const status = sessionResult?.status ?? 'unauthenticated';
  const sessionUserId = session?.user.id;
  // The learner and course an enrollment answer belongs to; signed out, there is nothing to check.
  const checkKey = sessionUserId ? `${sessionUserId}:${courseId}` : null;
  const [answer, setAnswer] = useState<{ key: string; enrolled: boolean } | null>(null);
  const checking = status === 'loading' || (checkKey !== null && answer?.key !== checkKey);
  const enrolled = checkKey !== null && answer?.key === checkKey && answer.enrolled;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const updateEnrolled = useCallback((key: string, value: boolean, learning: CourseLearning | null = null) => {
    setAnswer({ key, enrolled: value });
    onEnrollmentChange?.(value, learning);
  }, [onEnrollmentChange]);

  useEffect(() => {
    if (status === 'loading') return;
    if (!checkKey) {
      onEnrollmentChange?.(false, null);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/enrollments/check?courseId=${encodeURIComponent(courseId)}`, { signal: controller.signal })
      .then((response) => response.json())
      .then((data) => {
        if (controller.signal.aborted) return;
        const isEnrolled = data.enrolled === true;
        updateEnrolled(checkKey, isEnrolled, data.learning ?? null);
        // Back from signing in after pressing buy: open the order review instead of asking for a second press.
        if (takeBuyIntent({ type: 'course', id: courseId }) && !isEnrolled && price > 0) setOpen(true);
      })
      .catch(() => { if (!controller.signal.aborted) updateEnrolled(checkKey, false); });
    return () => controller.abort();
  }, [checkKey, status, courseId, price, onEnrollmentChange, updateEnrolled]);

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
      setOpen(true);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(COURSE_PAYMENT_CONTRACT.enrollEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ courseId }),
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
      <Button ref={triggerRef} type="button" size={size} className="w-full tabular-nums" disabled={checking || loading} aria-busy={checking || loading} onClick={enrolled ? () => router.push(`/courses/${courseSlug}/learn`) : handleEnroll}>
        {checking || loading ? <Spinner data-icon="inline-start" aria-hidden="true" /> : enrolled ? <PlayCircle data-icon="inline-start" aria-hidden="true" /> : null}
        {checking ? 'กำลังตรวจสอบ…' : loading ? 'กำลังดำเนินการ…' : enrolled ? 'เข้าเรียน' : price === 0 ? 'ลงทะเบียนเรียนฟรี' : `ซื้อคอร์สนี้ ${thbFormatter.format(price)}`}
      </Button>
      <CheckoutDialog key={`${sessionUserId}:${courseId}`} open={open} onClose={() => setOpen(false)} target={{ type: 'course', id: courseId }} returnFocusRef={triggerRef} onEnrolled={markEnrolled} />
      <Modal isOpen={Boolean(error)} onClose={() => setError(null)} returnFocusRef={triggerRef} type="error" title="เกิดข้อผิดพลาด">{error}</Modal>
    </>
  );
}
