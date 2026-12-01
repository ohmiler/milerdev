// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { BUY_INTENT_MAX_AGE_MS, rememberBuyIntent, takeBuyIntent } from '@/components/checkout/buy-intent';

const NOW = Date.UTC(2026, 11, 1, 5, 0, 0);
const BUNDLE = { type: 'bundle', id: 'bundle-1' } as const;

afterEach(() => window.localStorage.clear());

describe('what a guest meant to buy before signing in', () => {
  it('answers yes once for the same product while it is fresh', () => {
    rememberBuyIntent(BUNDLE, NOW);
    expect(takeBuyIntent(BUNDLE, NOW + 5 * 60_000)).toBe(true);
    expect(takeBuyIntent(BUNDLE, NOW + 5 * 60_000)).toBe(false);
  });

  it('leaves the intent for its own product when another product asks', () => {
    rememberBuyIntent(BUNDLE, NOW);
    expect(takeBuyIntent({ type: 'course', id: 'bundle-1' }, NOW)).toBe(false);
    expect(takeBuyIntent({ type: 'bundle', id: 'bundle-2' }, NOW)).toBe(false);
    expect(takeBuyIntent(BUNDLE, NOW)).toBe(true);
  });

  it('forgets an intent older than the limit instead of opening checkout on a later visit', () => {
    rememberBuyIntent(BUNDLE, NOW);
    expect(takeBuyIntent(BUNDLE, NOW + BUY_INTENT_MAX_AGE_MS + 1)).toBe(false);
    expect(window.localStorage.length).toBe(0);
  });

  it('ignores and clears a value it cannot read', () => {
    window.localStorage.setItem('milerdev.buy-intent', '{not json');
    expect(takeBuyIntent(BUNDLE, NOW)).toBe(false);
    expect(window.localStorage.length).toBe(0);
    window.localStorage.setItem('milerdev.buy-intent', JSON.stringify({ type: 'payment', id: 'bundle-1', at: NOW }));
    expect(takeBuyIntent(BUNDLE, NOW)).toBe(false);
    expect(window.localStorage.length).toBe(0);
  });
});
