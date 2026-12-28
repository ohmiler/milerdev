import 'server-only';

import type { AppSession as Session } from '@/lib/auth/types';
import { toNavbarSession } from '@/lib/navigation-model';

/**
 * Reads the current session on dynamic pages so the navbar renders the right guest or member
 * actions on first paint without flashing loading skeletons. Returns `undefined` outside a
 * request context (e.g. unit tests) so the navbar gracefully falls back to `useSession()`.
 */
export async function readNavbarSession(): Promise<Session | null | undefined> {
  try {
    const { getRequestSession } = await import('@/lib/auth/request-session');
    return toNavbarSession(await getRequestSession());
  } catch {
    return undefined;
  }
}
