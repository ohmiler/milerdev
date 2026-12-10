import { describe, expect, it } from 'vitest';

import { openTeachingSyncChannel, resolveSyncedSlideIndex } from '@/lib/courses/presenter-sync';

describe('presenter-sync helpers', () => {
  it('matches step IDs directly and maps hook <-> cover across screens', () => {
    const slideDeck = [{ id: 'cover' }, { id: 's1' }, { id: 's2' }];
    const presenterSlides = [{ id: 'hook' }, { id: 's1' }, { id: 's2' }];
    const presenterNoHook = [{ id: 's1' }, { id: 's2' }];

    expect(resolveSyncedSlideIndex(slideDeck, 'hook')).toBe(0);
    expect(resolveSyncedSlideIndex(slideDeck, 's2')).toBe(2);
    expect(resolveSyncedSlideIndex(presenterSlides, 'cover')).toBe(0);
    expect(resolveSyncedSlideIndex(presenterNoHook, 'cover')).toBe(0);
    expect(resolveSyncedSlideIndex(slideDeck, 'missing')).toBe(-1);
  });

  it('degrades gracefully when BroadcastChannel is unavailable', () => {
    const original = globalThis.BroadcastChannel;
    // @ts-expect-error testing missing browser API
    delete globalThis.BroadcastChannel;
    try {
      const sync = openTeachingSyncChannel(() => undefined);
      expect(() =>
        sync.post({ type: 'peer-ready', lessonId: 'l1', sender: 'presenter' }),
      ).not.toThrow();
      expect(() => sync.close()).not.toThrow();
    } finally {
      globalThis.BroadcastChannel = original;
    }
  });
});
