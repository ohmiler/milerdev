'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { useCountdownNow } from '@/lib/hooks/use-countdown-now';

const FIRST_WAIT_MS = 4_000;
// Each wait is twice the last, so the tries cover the 15 minutes a page may stay cached (ADR 0029).
const MAX_TRIES = 8;

/**
 * Asks for the page again once the promotion it shows has ended on the visitor's clock. A cached page can
 * still carry the sale prices: the first visit after the end is answered with it while a new one is made.
 * The new page has no promotion, or a later one, so this unmounts or waits for the next end.
 */
export default function PromotionEndRefresh({ endsAt }: { endsAt: string }) {
  const router = useRouter();
  const now = useCountdownNow(endsAt);
  const ended = now !== null && Date.parse(endsAt) <= now;

  useEffect(() => {
    if (!ended) return;
    let timerId: number;
    const waitForTry = (tries: number) => {
      if (tries >= MAX_TRIES) return;
      timerId = window.setTimeout(() => {
        // The new page may drop the offer; never take an open checkout away from a buyer.
        if (!document.querySelector('[role="dialog"]')) router.refresh();
        waitForTry(tries + 1);
      }, FIRST_WAIT_MS * 2 ** tries);
    };
    waitForTry(0);
    return () => window.clearTimeout(timerId);
  }, [ended, router]);

  return null;
}
