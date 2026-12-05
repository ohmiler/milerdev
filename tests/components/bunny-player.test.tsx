// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/bunny/player-adapter', () => ({ connectBunnyPlayer: vi.fn() }));

import BunnyPlayer from '@/components/video/BunnyPlayer';
import { connectBunnyPlayer } from '@/lib/bunny/player-adapter';

describe('BunnyPlayer trusted adapter lifecycle', () => {
  it.each([
    ['https://www.youtube.com/watch?v=video-one', 'https://www.youtube-nocookie.com/embed/video-one?autoplay=1&rel=0'],
    ['https://www.youtube.com/watch?si=abc&v=video-one#t=10', 'https://www.youtube-nocookie.com/embed/video-one?autoplay=1&rel=0'],
    ['https://www.youtube.com/shorts/video-one?feature=share', 'https://www.youtube-nocookie.com/embed/video-one?autoplay=1&rel=0'],
    ['https://www.youtube.com/live/video-one', 'https://www.youtube-nocookie.com/embed/video-one?autoplay=1&rel=0'],
    ['https://www.youtube-nocookie.com/embed/video-one', 'https://www.youtube-nocookie.com/embed/video-one?autoplay=1&rel=0'],
    ['https://vimeo.com/123456', 'https://player.vimeo.com/video/123456?dnt=1&autoplay=1'],
    ['https://vimeo.com/123456/a1b2c3d4e5', 'https://player.vimeo.com/video/123456?dnt=1&h=a1b2c3d4e5&autoplay=1'],
    ['https://player.vimeo.com/video/123456?h=a1b2c3d4e5', 'https://player.vimeo.com/video/123456?dnt=1&h=a1b2c3d4e5&autoplay=1'],
  ])('uses provider privacy options for %s without requiring analytics consent', (videoId, expectedUrl) => {
    render(<BunnyPlayer videoId={videoId} autoplay />);
    expect(screen.getByTitle('วิดีโอตัวอย่างคอร์ส').getAttribute('src')).toBe(expectedUrl);
    expect(connectBunnyPlayer).not.toHaveBeenCalled();
  });

  it('passes autoplay=true to Bunny embeds when autoplay is enabled and preserves signed query params', () => {
    vi.mocked(connectBunnyPlayer).mockReturnValue({ disconnect: vi.fn() });
    render(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one?token=abc&expires=1999999999"
        autoplay
      />,
    );

    const frame = screen.getByTitle('วิดีโอตัวอย่างคอร์ส');
    expect(frame.getAttribute('src')).toBe(
      'https://iframe.mediadelivery.net/embed/123/video-one?token=abc&expires=1999999999&autoplay=true',
    );
    expect(connectBunnyPlayer).toHaveBeenCalledOnce();
  });

  it.each(['', '   ', 'javascript:alert(1)', '/courses/self', 'https://www.youtube.com/channel/UC123'])(
    'shows the empty state instead of rendering an unsafe or blank iframe for %s',
    (videoId) => {
      const { container } = render(<BunnyPlayer videoId={videoId} mode="preview" />);
      expect(container.querySelector('iframe')).toBeNull();
      expect(screen.getByText('ไม่สามารถแสดงวิดีโอตัวอย่างนี้ได้')).toBeTruthy();
    },
  );

  it('uses preview-appropriate copy without lesson progress text and delegates onRetry in preview mode', async () => {
    vi.useFakeTimers();
    const onRetry = vi.fn();
    render(
      <BunnyPlayer
        videoId="https://www.youtube.com/watch?v=video-slow"
        mode="preview"
        onRetry={onRetry}
      />,
    );

    await act(async () => {
      vi.advanceTimersByTime(8_000);
    });

    expect(screen.getByText('วิดีโอกำลังโหลดช้าผิดปกติ')).toBeTruthy();
    expect(screen.getByText(/ลองโหลดวิดีโอตัวอย่างใหม่อีกครั้ง/)).toBeTruthy();
    expect(screen.queryByText(/ความคืบหน้า/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'ลองโหลดวิดีโออีกครั้ง' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('connects only Bunny embeds, stays connected across onReady/onLoad, and cleans up when the lesson URL changes', () => {
    const disconnect = vi.fn();
    vi.mocked(connectBunnyPlayer).mockReturnValue({ disconnect });
    const callbacks = {
      onTimeUpdate: vi.fn(),
      onPlay: vi.fn(),
      onPause: vi.fn(),
      onEnded: vi.fn(),
      onError: vi.fn(),
      onResume: vi.fn(),
    };
    const view = render(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one"
        lessonTitle="บทที่หนึ่ง"
        resumeAtSeconds={42}
        {...callbacks}
      />,
    );

    expect(connectBunnyPlayer).toHaveBeenCalledOnce();
    expect(connectBunnyPlayer).toHaveBeenCalledWith(expect.objectContaining({
      frame: expect.objectContaining({
        src: 'https://iframe.mediadelivery.net/embed/123/video-one',
      }),
      resumeAtSeconds: 42,
      callbacks: expect.any(Object),
    }));

    const connectionInput = vi.mocked(connectBunnyPlayer).mock.calls[0][0];
    act(() => connectionInput.callbacks.onReady?.());
    expect(disconnect).not.toHaveBeenCalled();
    expect(connectBunnyPlayer).toHaveBeenCalledOnce();

    fireEvent.load(screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง'));
    expect(disconnect).not.toHaveBeenCalled();
    expect(connectBunnyPlayer).toHaveBeenCalledOnce();
    expect(screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง')).toBeTruthy();

    // Updating resumeAtSeconds on the same lesson does not tear down active playback.
    view.rerender(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one"
        lessonTitle="บทที่หนึ่ง"
        resumeAtSeconds={55}
        {...callbacks}
      />,
    );
    expect(disconnect).not.toHaveBeenCalled();
    expect(connectBunnyPlayer).toHaveBeenCalledOnce();

    view.rerender(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-next"
        lessonTitle="บทถัดไป"
        resumeAtSeconds={88}
        {...callbacks}
      />,
    );
    expect(disconnect).toHaveBeenCalledOnce();
    expect(connectBunnyPlayer).toHaveBeenCalledTimes(2);
    expect(connectBunnyPlayer).toHaveBeenLastCalledWith(expect.objectContaining({
      frame: expect.objectContaining({
        src: 'https://iframe.mediadelivery.net/embed/123/video-next',
      }),
      resumeAtSeconds: 88,
    }));

    view.rerender(
      <BunnyPlayer
        videoId="https://www.youtube.com/watch?v=video-two"
        lessonTitle="บทที่สอง"
        {...callbacks}
      />,
    );
    expect(disconnect).toHaveBeenCalledTimes(2);
    expect(connectBunnyPlayer).toHaveBeenCalledTimes(2);
    expect(screen.getByTitle('วิดีโอบทเรียน บทที่สอง')).toBeTruthy();
  });

  it('re-pings Bunny ready handshake on iframe load without disconnecting when onReady has not arrived yet', () => {
    const disconnect = vi.fn();
    vi.mocked(connectBunnyPlayer).mockReturnValue({ disconnect });
    render(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one"
        lessonTitle="บทที่หนึ่ง"
      />,
    );

    const frame = screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง') as HTMLIFrameElement;
    const postMessage = vi.fn();
    Object.defineProperty(frame, 'contentWindow', { value: { postMessage }, configurable: true });

    fireEvent.load(frame);
    expect(disconnect).not.toHaveBeenCalled();
    expect(connectBunnyPlayer).toHaveBeenCalledOnce();
    expect(postMessage).toHaveBeenCalledWith(
      expect.stringContaining('"value":"ready"'),
      'https://iframe.mediadelivery.net',
    );
  });

  it('turns trusted player errors into an inline reload action', () => {
    const disconnect = vi.fn();
    vi.mocked(connectBunnyPlayer).mockReturnValue({ disconnect });
    render(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one"
        lessonTitle="บทที่หนึ่ง"
      />,
    );
    fireEvent.load(screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง'));
    expect(connectBunnyPlayer).toHaveBeenCalledOnce();
    expect(disconnect).not.toHaveBeenCalled();
    const input = vi.mocked(connectBunnyPlayer).mock.calls[0][0];

    act(() => input.callbacks.onError?.());
    const retry = screen.getByRole('button', { name: 'ลองโหลดวิดีโออีกครั้ง' });
    const firstFrame = screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง');
    fireEvent.click(retry);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(connectBunnyPlayer).toHaveBeenCalledTimes(2);
    expect(screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง')).not.toBe(firstFrame);
  });

  it('does not lazy-load the primary lesson video iframe and shows a reduced-motion-safe navy shimmer until ready', () => {
    vi.mocked(connectBunnyPlayer).mockReturnValue({ disconnect: vi.fn() });
    const { container } = render(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one"
        lessonTitle="บทที่หนึ่ง"
      />,
    );

    const frame = screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง');
    expect(frame.getAttribute('loading')).toBeNull();
    expect(frame.parentElement?.className).toContain('bg-navy');
    expect(frame.parentElement?.className).not.toContain('bg-muted');

    const shimmer = container.querySelector('[data-player-loading]');
    expect(shimmer).toBeTruthy();
    expect(shimmer?.className).toContain('motion-reduce:animate-none');

    const input = vi.mocked(connectBunnyPlayer).mock.calls[0][0];
    act(() => input.callbacks.onReady?.());
    expect(container.querySelector('[data-player-loading]')).toBeNull();
  });

  it('suppresses the slow-load alert when a pre-hydrated non-Bunny iframe already completed loading', async () => {
    vi.useFakeTimers();
    const getEntriesByName = vi.spyOn(window.performance, 'getEntriesByName').mockReturnValue([
      {
        initiatorType: 'iframe',
        responseEnd: 145,
      } as unknown as PerformanceEntry,
    ]);

    try {
      const { container } = render(
        <BunnyPlayer
          videoId="https://www.youtube.com/watch?v=video-prehydrated"
          lessonTitle="บทที่หนึ่ง"
        />,
      );

      await act(async () => {
        await Promise.resolve();
        vi.advanceTimersByTime(8_000);
      });

      expect(screen.queryByText('วิดีโอกำลังโหลดช้าผิดปกติ')).toBeNull();
      expect(container.querySelector('[data-player-loading]')).toBeNull();
    } finally {
      getEntriesByName.mockRestore();
    }
  });

  it('clears the slow-load alert when the learner interacts with a working pre-hydrated non-Bunny iframe', async () => {
    vi.useFakeTimers();
    render(
      <BunnyPlayer
        videoId="https://vimeo.com/654321"
        lessonTitle="บทที่หนึ่ง"
      />,
    );

    await act(async () => {
      vi.advanceTimersByTime(8_000);
    });
    expect(screen.getByText('วิดีโอกำลังโหลดช้าผิดปกติ')).toBeTruthy();

    const frame = screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง') as HTMLIFrameElement;
    Object.defineProperty(document, 'activeElement', { value: frame, configurable: true });
    try {
      act(() => {
        window.dispatchEvent(new Event('blur'));
      });
      expect(screen.queryByText('วิดีโอกำลังโหลดช้าผิดปกติ')).toBeNull();
    } finally {
      Object.defineProperty(document, 'activeElement', { value: document.body, configurable: true });
    }
  });

  it('offers reload and dismiss actions when the iframe stays slow without permanently covering non-Bunny embeds', async () => {
    vi.useFakeTimers();
    render(
      <BunnyPlayer
        videoId="https://www.youtube.com/watch?v=video-slow"
        lessonTitle="บทที่หนึ่ง"
      />,
    );

    await act(async () => {
      vi.advanceTimersByTime(8_000);
    });

    expect(screen.getByRole('button', { name: 'ลองโหลดวิดีโออีกครั้ง' })).toBeTruthy();
    const dismissButton = screen.getByRole('button', { name: 'ปิดข้อความนี้' });
    fireEvent.click(dismissButton);

    expect(screen.queryByText('วิดีโอกำลังโหลดช้าผิดปกติ')).toBeNull();
    expect(screen.queryByRole('button', { name: 'ปิดข้อความนี้' })).toBeNull();
  });

  it('offers the same reload action when the iframe stays slow', async () => {
    vi.useFakeTimers();
    vi.mocked(connectBunnyPlayer).mockReturnValue({ disconnect: vi.fn() });
    render(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one"
        lessonTitle="บทที่หนึ่ง"
      />,
    );

    await act(async () => {
      vi.advanceTimersByTime(8_000);
    });
    expect(connectBunnyPlayer).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'ลองโหลดวิดีโออีกครั้ง' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ปิดข้อความนี้' })).toBeTruthy();
  });
});

it('connects a preloaded iframe even when its load event happened before hydration', () => {
  vi.mocked(connectBunnyPlayer).mockClear();
  render(<BunnyPlayer videoId="https://iframe.mediadelivery.net/embed/123/preloaded" resumeAtSeconds={37} />);
  expect(connectBunnyPlayer).toHaveBeenCalledWith(expect.objectContaining({ resumeAtSeconds: 37 }));
  cleanup();
});
