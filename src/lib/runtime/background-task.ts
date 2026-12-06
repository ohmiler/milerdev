import 'server-only';

import { after } from 'next/server';
import { logError } from '@/lib/error-handler';

/**
 * Schedules non-critical post-response work (such as transactional emails or operator alerts)
 * via Next.js `after()` so the HTTP response returns immediately while the runtime waits for
 * completion during graceful shutdown. Falls back to fire-and-forget when invoked outside a
 * Next.js request scope (e.g., direct Vitest route-handler or MySQL integration tests).
 */
export function runAfterResponse(task: () => Promise<unknown>, action: string): void {
  const execute = () =>
    Promise.resolve()
      .then(task)
      .catch((error) => {
        logError(error instanceof Error ? error : new Error(String(error)), { action });
      });

  try {
    after(execute);
  } catch {
    void execute();
  }
}
