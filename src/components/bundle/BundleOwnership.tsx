'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import BundleEnrollButton from '@/components/bundle/BundleEnrollButton';
import { CHECKOUT_REQUEST_TIMEOUT_MS } from '@/components/checkout/checkout-contract';
import { Badge } from '@/components/ui/badge';
import { useSession } from '@/lib/auth-client';
import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { deriveBundleOwnership, type BundleOwnership } from '@/lib/bundles/bundle-ownership';
import { deadlineSignal } from '@/lib/deadline-signal';

/** 'failed' means nobody knows what this member owns, so the page must not offer the price to them. */
export type OwnershipCheck = 'checking' | 'ready' | 'failed';

type OwnershipContextValue = {
  check: OwnershipCheck;
  ownership: BundleOwnership;
  retry: () => void;
  /** Every course of the bundle was just granted, so the page can say so without asking again. */
  markComplete: () => void;
};

type OwnershipAnswer =
  | { key: string; state: 'resolved'; ownedCourseIds: ReadonlySet<string> }
  | { key: string; state: 'error' };

const OwnershipContext = createContext<OwnershipContextValue | null>(null);

/**
 * Asks what the signed-in member already has of this bundle. The bundle and sale pages are cached and the
 * same for everyone, so they learn this in the browser (ADR 0029). It only decides what the page offers:
 * the order review checks again on the server before any payment.
 */
export function BundleOwnershipProvider({
  bundleId,
  courses,
  bundleFormatted,
  children,
}: {
  bundleId: string;
  courses: ReadonlyArray<{ id: string; title: string; slug: string }>;
  bundleFormatted: string;
  children: ReactNode;
}) {
  const session = useSession();
  const memberId = session?.data?.user?.id;
  // The member and bundle an answer belongs to; signed out, there is nothing to ask.
  const checkKey = memberId ? `${memberId}:${bundleId}` : null;
  const [answer, setAnswer] = useState<OwnershipAnswer | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!checkKey) return;
    const controller = new AbortController();
    fetch(`/api/bundles/${encodeURIComponent(bundleId)}/ownership`, {
      signal: deadlineSignal(CHECKOUT_REQUEST_TIMEOUT_MS, controller.signal),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Bundle ownership check failed (${response.status})`);
        return await response.json() as { ownedCourseIds: string[] };
      })
      .then(({ ownedCourseIds }) => {
        if (!controller.signal.aborted) {
          setAnswer({ key: checkKey, state: 'resolved', ownedCourseIds: new Set(ownedCourseIds) });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnswer({ key: checkKey, state: 'error' });
      });
    return () => controller.abort();
  }, [checkKey, bundleId, attempt]);

  const retry = useCallback(() => {
    setAnswer(null);
    setAttempt((current) => current + 1);
  }, []);
  const markComplete = useCallback(() => {
    if (checkKey) {
      setAnswer({ key: checkKey, state: 'resolved', ownedCourseIds: new Set(courses.map((course) => course.id)) });
    }
  }, [checkKey, courses]);

  const current = checkKey !== null && answer?.key === checkKey ? answer : null;
  const check: OwnershipCheck = checkKey === null || current?.state === 'resolved'
    ? 'ready'
    : current?.state === 'error' ? 'failed' : 'checking';
  const value = useMemo<OwnershipContextValue>(() => ({
    check,
    ownership: deriveBundleOwnership(
      courses,
      current?.state === 'resolved' ? current.ownedCourseIds : new Set(),
      bundleFormatted,
    ),
    retry,
    markComplete,
  }), [check, courses, current, bundleFormatted, retry, markComplete]);

  return <OwnershipContext.Provider value={value}>{children}</OwnershipContext.Provider>;
}

export function useBundleOwnership(): OwnershipContextValue {
  const value = useContext(OwnershipContext);
  if (!value) throw new Error('useBundleOwnership needs a BundleOwnershipProvider above it');
  return value;
}

/** The bundle's buy button, with what the member already owns. */
export function BundleBuyButton({
  bundleId,
  bundleSlug,
  price,
  actions,
  size,
}: {
  bundleId: string;
  bundleSlug: string;
  price: BundleDecisionFacts['price'];
  actions: BundleDecisionFacts['actions'];
  size?: 'default' | 'lg';
}) {
  const { check, ownership, retry, markComplete } = useBundleOwnership();
  return (
    <BundleEnrollButton
      bundleId={bundleId}
      bundleSlug={bundleSlug}
      decisionFacts={{ price, ownership, actions }}
      ownershipCheck={check}
      onRetryOwnership={retry}
      onEnrolled={markComplete}
      size={size}
    />
  );
}

/** Marks a course of the bundle the member already has. */
export function OwnedCourseBadge({ courseId }: { courseId: string }) {
  const { ownership } = useBundleOwnership();
  return ownership.ownedCourses.some((course) => course.id === courseId)
    ? <Badge variant="secondary">มีสิทธิ์เรียนแล้ว</Badge>
    : null;
}
