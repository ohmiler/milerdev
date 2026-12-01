import { describe, expect, it } from 'vitest';

import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { deriveBundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { pickHomeBundle } from '@/lib/home/bundle-offer';

const NOW = new Date('2026-12-01T10:00:00.000Z');

function bundle(id: string, price: number, coursePrices: number[], lessonCount = 10): PublishedBundle {
  return {
    id,
    slug: id,
    title: `Bundle ${id}`,
    description: null,
    decisionFacts: deriveBundleDecisionFacts({
      slug: id,
      price,
      courses: coursePrices.map((regularPrice, index) => ({
        id: `${id}-c${index}`,
        title: `Course ${index}`,
        slug: `${id}-c${index}`,
        orderIndex: index,
        regularPrice,
        lessonCount,
      })),
    }, { now: NOW }),
  };
}

describe('Home bundle offer', () => {
  it('offers the bundle with the most courses among those that save money', () => {
    const pair = bundle('pair', 3000, [2500, 2500]);
    const all = bundle('all', 2990, [1250, 1250, 795, 795]);

    expect(pickHomeBundle([pair, all])?.id).toBe('all');
  });

  it('keeps the oldest bundle when two have as many courses', () => {
    expect(pickHomeBundle([bundle('older', 3000, [2500, 2500]), bundle('newer', 2000, [2500, 2500])])?.id).toBe('older');
  });

  it('offers nothing that costs as much as or more than buying separately, or is not ready', () => {
    expect(pickHomeBundle([bundle('equal', 5000, [2500, 2500])])).toBeNull();
    expect(pickHomeBundle([bundle('dearer', 6000, [2500, 2500])])).toBeNull();
    expect(pickHomeBundle([bundle('empty', 1000, [2500, 2500], 0)])).toBeNull();
    expect(pickHomeBundle([])).toBeNull();
  });
});
