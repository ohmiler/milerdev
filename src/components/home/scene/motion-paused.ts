import { useSyncExternalStore } from 'react';

// One switch for every moving scene on the page: a visitor who stops the hero has stopped the closing band too.
let paused = false;
const listeners = new Set<() => void>();

export function setMotionPaused(next: boolean): void {
  if (paused === next) return;
  paused = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMotionPaused(): boolean {
  return useSyncExternalStore(subscribe, () => paused, () => false);
}
