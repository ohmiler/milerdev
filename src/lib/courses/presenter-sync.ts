export const TEACHING_SYNC_CHANNEL = 'milerdev-teaching-sync';

export type TeachingSyncMessage =
  | { type: 'slide-change'; lessonId: string; slideId: string; sender: 'presenter' | 'slides' }
  | { type: 'toggle-code'; lessonId: string; visible: boolean; sender: 'presenter' | 'slides' }
  | { type: 'navigate-lesson'; lessonId: string; sender: 'presenter' | 'slides' }
  | { type: 'request-sync'; lessonId: string; sender: 'presenter' | 'slides' }
  | { type: 'peer-ready'; lessonId: string; sender: 'presenter' | 'slides' };

/**
 * Maps slide IDs between Presenter Mode (`hook` + step IDs) and Slide View (`cover` + step IDs)
 * so both screens stay aligned even if a lesson has no hook text.
 */
export function resolveSyncedSlideIndex(
  slides: ReadonlyArray<{ id: string }>,
  incomingSlideId: string,
): number {
  if (slides.length === 0) return -1;
  const direct = slides.findIndex((slide) => slide.id === incomingSlideId);
  if (direct >= 0) return direct;

  if (incomingSlideId === 'hook') {
    return slides.findIndex((slide) => slide.id === 'cover');
  }
  if (incomingSlideId === 'cover') {
    const hookIndex = slides.findIndex((slide) => slide.id === 'hook');
    return hookIndex >= 0 ? hookIndex : 0;
  }

  return -1;
}

export function openTeachingSyncChannel(
  onMessage: (message: TeachingSyncMessage) => void,
): { post: (message: TeachingSyncMessage) => void; close: () => void } {
  if (typeof BroadcastChannel === 'undefined') {
    return {
      post: () => undefined,
      close: () => undefined,
    };
  }

  const channel = new BroadcastChannel(TEACHING_SYNC_CHANNEL);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const data = event.data as Partial<TeachingSyncMessage> | null;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
    onMessage(data as TeachingSyncMessage);
  };

  return {
    post: (message: TeachingSyncMessage) => {
      try {
        channel.postMessage(message);
      } catch {
        // Ignore closed-channel errors during navigation
      }
    },
    close: () => {
      try {
        channel.close();
      } catch {
        // Ignore close errors
      }
    },
  };
}
