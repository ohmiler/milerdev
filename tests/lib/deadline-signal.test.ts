import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deadlineSignal } from '@/lib/deadline-signal';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('aborts with a timeout once the time is up, without touching the parent', () => {
  const parent = new AbortController();
  const signal = deadlineSignal(1_000, parent.signal);
  vi.advanceTimersByTime(999);
  expect(signal.aborted).toBe(false);
  vi.advanceTimersByTime(1);
  expect(signal.aborted).toBe(true);
  expect((signal.reason as DOMException).name).toBe('TimeoutError');
  expect(parent.signal.aborted).toBe(false);
});

it('aborts with the parent and leaves no timer behind', () => {
  const parent = new AbortController();
  const signal = deadlineSignal(1_000, parent.signal);
  parent.abort('unmounted');
  expect(signal.aborted).toBe(true);
  expect(signal.reason).toBe('unmounted');
  expect(vi.getTimerCount()).toBe(0);
});

it('starts aborted when the parent already is', () => {
  const signal = deadlineSignal(1_000, AbortSignal.abort('gone'));
  expect(signal.reason).toBe('gone');
  expect(vi.getTimerCount()).toBe(0);
});
