import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
}));

vi.mock('next/server', () => ({
  after: mocks.after,
}));

import { runInBackground, runWithExecutionContext } from '@/lib/runtime/background';

describe('Workers background execution helper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registers promises with ctx.waitUntil while preserving ExecutionContext receiver binding', async () => {
    const registered: Promise<unknown>[] = [];
    const strictContext = {
      tag: 'cloudflare-ctx',
      waitUntil(this: { tag?: string }, promise: Promise<unknown>) {
        if (this?.tag !== 'cloudflare-ctx') {
          throw new TypeError('Illegal invocation');
        }
        registered.push(promise);
      },
    };

    let completed = false;
    runWithExecutionContext(strictContext, () => {
      runInBackground(
        Promise.resolve().then(() => {
          completed = true;
        }),
      );
    });

    expect(registered).toHaveLength(1);
    expect(mocks.after).not.toHaveBeenCalled();
    await Promise.all(registered);
    expect(completed).toBe(true);
  });

  it('falls back to Next.js after() when no Cloudflare ExecutionContext is active', async () => {
    const callbacks: Array<() => Promise<unknown>> = [];
    mocks.after.mockImplementation((cb: () => Promise<unknown>) => {
      callbacks.push(cb);
    });

    runInBackground(Promise.resolve('ok'));

    expect(mocks.after).toHaveBeenCalledTimes(1);
    await expect(callbacks[0]()).resolves.toBeUndefined();
  });

  it('swallows outside-request-scope errors from after() and prevents unhandled rejections', async () => {
    mocks.after.mockImplementation(() => {
      throw new Error('after was called outside a request scope');
    });

    const rejected = Promise.reject(new Error('smtp boom'));
    expect(() => runInBackground(rejected)).not.toThrow();

    // Yield microtasks to verify no unhandled rejection escapes.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
