import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** A server that accepts the request and never answers. Like the browser's fetch, it settles only when the caller aborts. */
export const neverAnswers = (_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
  init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
});

/** Moves fake time forward and lets React settle what the timers released. */
export const waitMs = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
