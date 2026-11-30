// Which published bundle Home offers beside the learning path.
import type { PublishedBundle } from '@/lib/bundles/published-bundles';

/**
 * A bundle that is on sale and cheaper than buying its courses separately today; among those, the one with
 * the most courses, then the oldest. Null when no bundle saves the buyer money.
 */
export function pickHomeBundle(bundles: readonly PublishedBundle[]): PublishedBundle | null {
  const offers = bundles.filter((bundle) =>
    bundle.decisionFacts.readiness === 'ready' && bundle.decisionFacts.price.comparison.kind === 'savings');
  if (offers.length === 0) return null;
  return offers.reduce((best, bundle) =>
    bundle.decisionFacts.evidence.courseCount > best.decisionFacts.evidence.courseCount ? bundle : best);
}
