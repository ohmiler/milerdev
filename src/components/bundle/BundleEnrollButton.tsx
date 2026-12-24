'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/auth-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';
import AccessCheckFailed from '@/components/checkout/AccessCheckFailed';
import { CHECKOUT_CONTRACT, CHECKOUT_REQUEST_TIMEOUT_MS } from '@/components/checkout/checkout-contract';
import { rememberBuyIntent, takeBuyIntent } from '@/components/checkout/buy-intent';
import Modal from '@/components/ui/Modal';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';
import { deadlineSignal } from '@/lib/deadline-signal';
import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';

const CheckoutDialog = dynamic(() => import('@/components/checkout/CheckoutDialog'), {
  ssr: false,
});

interface BundleEnrollButtonProps {
  bundleId: string;
  bundleSlug: string;
  decisionFacts: Pick<BundleDecisionFacts, 'price' | 'ownership' | 'actions'>;
  // The sale page uses the large button.
  size?: 'default' | 'lg';
}

export const BUNDLE_PAYMENT_CONTRACT = {
  ...CHECKOUT_CONTRACT,
  enrollEndpoint: '/api/bundles/enroll', stripeEndpoint: '/api/stripe/bundle-checkout',
  slipEndpoint: '/api/bundles/slip/verify', slipFields: { file: 'slip', paymentId: 'paymentId' },
} as const;

export default function BundleEnrollButton({ bundleId, bundleSlug, decisionFacts, size = 'default' }: BundleEnrollButtonProps) {
  const router = useRouter();
  const sessionResult = useSession();
  const session = sessionResult?.data;
  const sessionStatus = sessionResult?.status ?? (session ? 'authenticated' : 'unauthenticated');
  const checkingSession = sessionStatus === 'loading';
  const [loading, setLoading] = useState(false);
  const [enrolled, setEnrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [hasOpenedCheckout, setHasOpenedCheckout] = useState(false);
  const openCheckout = useCallback(() => {
    setHasOpenedCheckout(true);
    setOpen(true);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sessionUserId = session?.user.id;
  const [checkoutUserId, setCheckoutUserId] = useState<string | undefined>(sessionUserId);
  // Keep an open CheckoutDialog mounted across transient session flickers; reset when a different user signs in.
  if (sessionUserId && sessionUserId !== checkoutUserId) {
    setCheckoutUserId(sessionUserId);
  } else if (!open && !sessionUserId && checkoutUserId !== undefined) {
    setCheckoutUserId(undefined);
  }
  const canBuy = !decisionFacts.price.isFree
    && decisionFacts.ownership.status !== 'complete'
    && decisionFacts.actions.acquisition.kind !== 'unavailable';

  // Back from signing in after pressing buy: open the order review instead of asking for a second press.
  // It opens once the page has painted; a cancelled frame leaves the intent for the effect that stays.
  useEffect(() => {
    if (!sessionUserId) return;
    const frame = window.requestAnimationFrame(() => {
      if (takeBuyIntent({ type: 'bundle', id: bundleId }) && canBuy) openCheckout();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [sessionUserId, bundleId, canBuy, openCheckout]);

  const handleEnroll = async () => {
    if (checkingSession) return;
    if (!session) {
      if (!decisionFacts.price.isFree) rememberBuyIntent({ type: 'bundle', id: bundleId });
      router.push(`/login?callbackUrl=/bundles/${bundleSlug}`);
      return;
    }
    if (!decisionFacts.price.isFree) {
      openCheckout();
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(BUNDLE_PAYMENT_CONTRACT.enrollEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bundleId }),
        signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS),
      });
      const data = await response.json();
      if (response.ok) { setEnrolled(true); router.refresh(); }
      else setError(data.error || 'ไม่สามารถลงทะเบียนเรียนได้');
    } catch { setError('ไม่สามารถเชื่อมต่อได้ กรุณาลองใหม่'); }
    finally { setLoading(false); }
  };

  if (enrolled || decisionFacts.ownership.status === 'complete') {
    return <Button asChild className="w-full"><Link href={decisionFacts.actions.complete.href}><CircleCheck data-icon="inline-start" aria-hidden="true" />{decisionFacts.actions.complete.label}</Link></Button>;
  }
  const disclosure = decisionFacts.ownership.disclosure ? <Alert><CircleAlert aria-hidden="true" /><AlertTitle>มีบางคอร์สอยู่ในบัญชีแล้ว</AlertTitle><AlertDescription>{decisionFacts.ownership.disclosure}</AlertDescription></Alert> : null;
  if (decisionFacts.actions.acquisition.kind === 'unavailable') {
    return <div className="flex flex-col gap-4">{disclosure}<Empty className="border"><EmptyHeader><EmptyMedia variant="icon"><CircleAlert aria-hidden="true" /></EmptyMedia><EmptyTitle>ชุดคอร์สนี้กำลังเตรียมเนื้อหา</EmptyTitle><EmptyDescription>จะเปิดให้ลงทะเบียนเรียนเมื่อทุกคอร์สในชุดมีบทเรียนพร้อมแล้ว</EmptyDescription></EmptyHeader></Empty></div>;
  }
  if (sessionStatus === 'error') {
    return <AccessCheckFailed retryRef={triggerRef} size={size} onRetry={() => void sessionResult.update()} />;
  }
  return (
    <>
      {disclosure}
      <Button ref={triggerRef} type="button" size={size} onClick={handleEnroll} disabled={checkingSession || loading} className="w-full tabular-nums" aria-busy={checkingSession || loading}>{checkingSession ? <><Spinner data-icon="inline-start" aria-hidden="true" />กำลังตรวจสอบ…</> : loading ? <><Spinner data-icon="inline-start" aria-hidden="true" />กำลังดำเนินการ…</> : decisionFacts.actions.acquisition.label}</Button>
      {open || hasOpenedCheckout ? (
        <CheckoutDialog key={`${checkoutUserId ?? 'guest'}:${bundleId}`} open={open} onClose={() => setOpen(false)} target={{ type: 'bundle', id: bundleId }} returnFocusRef={triggerRef} onEnrolled={() => { setEnrolled(true); router.refresh(); }} />
      ) : null}
      <Modal isOpen={Boolean(error)} onClose={() => setError(null)} returnFocusRef={triggerRef} type="error" title="เกิดข้อผิดพลาด">{error}</Modal>
    </>
  );
}
