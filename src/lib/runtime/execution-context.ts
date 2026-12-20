import { AsyncLocalStorage } from 'node:async_hooks';

export interface BackgroundExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const EXECUTION_CONTEXT_SYMBOL = Symbol.for('milerdev.executionContextStorage');

type GlobalWithExecutionContext = typeof globalThis & {
  [EXECUTION_CONTEXT_SYMBOL]?: AsyncLocalStorage<BackgroundExecutionContext>;
};

function getExecutionContextStorage(): AsyncLocalStorage<BackgroundExecutionContext> {
  const globalScope = globalThis as GlobalWithExecutionContext;
  if (!globalScope[EXECUTION_CONTEXT_SYMBOL]) {
    globalScope[EXECUTION_CONTEXT_SYMBOL] = new AsyncLocalStorage<BackgroundExecutionContext>();
  }
  return globalScope[EXECUTION_CONTEXT_SYMBOL];
}

function normalizeExecutionContext(ctx: unknown): BackgroundExecutionContext | null {
  if (!ctx || typeof ctx !== 'object') return null;
  const candidate = ctx as { waitUntil?: unknown };
  if (typeof candidate.waitUntil !== 'function') return null;
  const waitUntil = candidate.waitUntil as (promise: Promise<unknown>) => void;
  // Bind via wrapper arrow so Cloudflare Workers native ExecutionContext keeps its receiver.
  return {
    waitUntil(promise: Promise<unknown>) {
      waitUntil.call(ctx, promise);
    },
  };
}

export function runWithExecutionContext<T>(ctx: unknown, fn: () => T): T {
  const normalized = normalizeExecutionContext(ctx);
  if (!normalized) return fn();
  return getExecutionContextStorage().run(normalized, fn);
}

export function getExecutionContext(): BackgroundExecutionContext | undefined {
  return getExecutionContextStorage().getStore();
}
