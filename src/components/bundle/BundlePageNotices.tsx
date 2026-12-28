'use client';

import { useSearchParams } from 'next/navigation';

import PaymentCancellationNotice from '@/components/checkout/PaymentCancellationNotice';

/** Reads the return from a cancelled payment in the browser, so the page itself can be cached (ADR 0029). */
export default function BundlePageNotices() {
  if (useSearchParams().get('payment') !== 'cancelled') return null;

  return (
    // The notice sits between the black bar and the page's black opening.
    <div className="bg-navy">
      <PaymentCancellationNotice />
    </div>
  );
}
