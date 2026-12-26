'use client';

import { useSearchParams } from 'next/navigation';

import PaymentCancellationNotice from '@/components/checkout/PaymentCancellationNotice';

/** Reads the return from a cancelled payment in the browser, so the page itself can be cached (ADR 0029). */
export default function BundlePageNotices() {
  return useSearchParams().get('payment') === 'cancelled' ? <PaymentCancellationNotice /> : null;
}
