'use client';

import { useEffect, useState } from 'react';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const ONE_MINUTE_MS = 60 * 1000;
const ONE_SECOND_MS = 1000;

/**
 * Self-terminating client clock hook for countdowns.
 * - Starts at `null` to prevent SSR/client hydration mismatches.
 * - Switches automatically from 60s ticks to 1s ticks when remaining time crosses 24h (when `everySecondUnder24h` is enabled).
 * - Stops scheduling timers once `endsAt` passes so expired countdowns never wake idle tabs.
 */
export function useCountdownNow(
  endsAt: string | null | undefined,
  options: { alwaysEverySecond?: boolean; everySecondUnder24h?: boolean } = {},
): number | null {
  const { alwaysEverySecond = false, everySecondUnder24h = false } = options;
  const end = endsAt ? Date.parse(endsAt) : Number.NaN;
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(end)) return;

    let timerId: number | null = null;

    const tick = () => {
      const current = Date.now();
      setNow(current);

      const remaining = end - current;
      if (remaining <= 0) {
        return;
      }

      let delay = ONE_MINUTE_MS;
      if (alwaysEverySecond || (everySecondUnder24h && remaining <= ONE_DAY_MS)) {
        delay = Math.min(ONE_SECOND_MS, remaining);
      } else if (everySecondUnder24h && remaining - ONE_DAY_MS < ONE_MINUTE_MS) {
        delay = Math.max(ONE_SECOND_MS, remaining - ONE_DAY_MS);
      } else {
        delay = Math.min(ONE_MINUTE_MS, remaining);
      }

      timerId = window.setTimeout(tick, Math.max(100, delay));
    };

    tick();
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [end, alwaysEverySecond, everySecondUnder24h]);

  return now;
}
