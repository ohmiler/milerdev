'use client';

import { useEffect, useState } from 'react';
import { useSession } from '@/lib/auth-client';
import type { ContinueLearning } from '@/lib/learning/dashboard';
import ContinueLearningBar from './ContinueLearningBar';

/**
 * Loads the signed-in learner's continue-learning banner on the client so the
 * Home page HTML stays publicly cacheable via Cloudflare KV ISR.
 */
export default function HomeContinueLearningSlot() {
  const { data: session } = useSession();
  const memberId = session?.user?.id ?? null;
  const [learning, setLearning] = useState<ContinueLearning | null>(null);

  useEffect(() => {
    if (!memberId) return;
    const controller = new AbortController();

    fetch('/api/learning/continue', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { learning?: ContinueLearning | null } | null) => {
        if (!controller.signal.aborted) {
          setLearning(data?.learning ?? null);
        }
      })
      .catch(() => {
        // Non-critical home banner; keep the page responsive if offline.
      });

    return () => controller.abort();
  }, [memberId]);

  if (!memberId || !learning) return null;
  return <ContinueLearningBar learning={learning} />;
}
