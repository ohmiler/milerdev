// A guest who presses buy is sent to sign in first. Remembering which product they meant to buy lets
// that product's page open checkout when they come back signed in, instead of asking for a second press.
// It lives in localStorage so it survives signing in within the same browser, including a verification
// link opened in another tab. It names only the product, and it opens the order review, never a payment.
export type BuyIntentTarget = { type: 'course' | 'bundle'; id: string };

const STORAGE_KEY = 'milerdev.buy-intent';
// Long enough to sign up by email (the link lasts 30 minutes), short enough not to surprise a later visit.
export const BUY_INTENT_MAX_AGE_MS = 60 * 60 * 1000;

type StoredIntent = BuyIntentTarget & { at: number };

function isStoredIntent(value: unknown): value is StoredIntent {
  if (!value || typeof value !== 'object') return false;
  const intent = value as Record<string, unknown>;
  return (intent.type === 'course' || intent.type === 'bundle')
    && typeof intent.id === 'string' && intent.id.length > 0
    && typeof intent.at === 'number' && Number.isFinite(intent.at);
}

export function rememberBuyIntent(target: BuyIntentTarget, now: number = Date.now()): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ type: target.type, id: target.id, at: now }));
  } catch {
    // Storage can be full or blocked; the buyer then presses buy again after signing in.
  }
}

/**
 * True once, when the remembered intent is for `target` and still fresh. A matching, stale or unreadable
 * intent is cleared; an intent for another product is left for that product's page.
 */
export function takeBuyIntent(target: BuyIntentTarget, now: number = Date.now()): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return false;
    let intent: unknown = null;
    try { intent = JSON.parse(raw); } catch { intent = null; }
    if (!isStoredIntent(intent)) {
      window.localStorage.removeItem(STORAGE_KEY);
      return false;
    }
    const age = now - intent.at;
    const fresh = age >= 0 && age <= BUY_INTENT_MAX_AGE_MS;
    const matches = intent.type === target.type && intent.id === target.id;
    if (!fresh || matches) window.localStorage.removeItem(STORAGE_KEY);
    return fresh && matches;
  } catch {
    return false;
  }
}
