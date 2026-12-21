'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useSession } from '@/lib/auth-client';
import type { ContinueLearning } from '@/lib/learning/dashboard';
import ContinueLearningBar from './ContinueLearningBar';

const HomeContinueLearningContext = createContext<ContinueLearning | null | undefined>(undefined);

function useFetchedContinueLearning(enabled: boolean): ContinueLearning | null {
  const { data: session } = useSession();
  const memberId = enabled ? (session?.user?.id ?? null) : null;
  const [loaded, setLoaded] = useState<{ memberId: string; learning: ContinueLearning | null } | null>(null);

  useEffect(() => {
    if (!memberId) return;
    const controller = new AbortController();

    fetch('/api/learning/continue', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { learning?: ContinueLearning | null } | null) => {
        if (!controller.signal.aborted) {
          setLoaded({ memberId, learning: data?.learning ?? null });
        }
      })
      .catch(() => {
        // Non-critical home banner; keep the page responsive if offline.
      });

    return () => controller.abort();
  }, [memberId]);

  if (!memberId || loaded?.memberId !== memberId) return null;
  return loaded.learning;
}

/**
 * Loads the signed-in learner's continue-learning state once on the client so the
 * Home page HTML stays publicly cacheable via Cloudflare KV ISR while coordinating
 * Hero CTA emphasis with the continue-learning bar without shifting the Hero.
 */
export function HomeContinueLearningProvider({ children }: { children: ReactNode }) {
  const learning = useFetchedContinueLearning(true);
  return (
    <HomeContinueLearningContext.Provider value={learning}>
      {children}
    </HomeContinueLearningContext.Provider>
  );
}

export function useHomeContinueLearning(): boolean {
  return Boolean(useContext(HomeContinueLearningContext));
}

function StandaloneContinueLearningSlot() {
  const learning = useFetchedContinueLearning(true);
  if (!learning) return null;
  return <ContinueLearningBar learning={learning} />;
}

export default function HomeContinueLearningSlot() {
  const contextLearning = useContext(HomeContinueLearningContext);
  if (contextLearning === undefined) {
    return <StandaloneContinueLearningSlot />;
  }
  if (!contextLearning) return null;
  return <ContinueLearningBar learning={contextLearning} />;
}
