import { after } from 'next/server';
import {
  getExecutionContext,
  runWithExecutionContext,
  type BackgroundExecutionContext,
} from '@/lib/runtime/execution-context';

export { runWithExecutionContext, type BackgroundExecutionContext };

/**
 * Registers an already-started background promise with the active Cloudflare Workers
 * `ExecutionContext.waitUntil()` (when running inside `worker/index.ts`), falling back
 * to Next.js `after()` on Node.js runtimes and swallowing outside-request-scope errors
 * in tests or CLI scripts.
 */
export function runInBackground(promise: Promise<unknown>): void {
  const safePromise = promise.then(
    () => undefined,
    () => undefined,
  );

  const ctx = getExecutionContext();
  if (ctx) {
    ctx.waitUntil(safePromise);
    return;
  }

  try {
    after(() => safePromise);
  } catch {
    // Outside a Next.js request scope (e.g., unit/integration tests or CLI scripts),
    // the already-started promise settles on its own without unhandled rejection.
  }
}
