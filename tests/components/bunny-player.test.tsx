// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/bunny/player-adapter', () => ({ connectBunnyPlayer: vi.fn() }));

import BunnyPlayer from '@/components/video/BunnyPlayer';
import { connectBunnyPlayer } from '@/lib/bunny/player-adapter';

describe('BunnyPlayer trusted adapter lifecycle', () => {
  it.each([
    ['https://www.youtube.com/watch?v=video-one', 'https://www.youtube-nocookie.com/embed/video-one?autoplay=1&rel=0'],
    ['https://www.youtube-nocookie.com/embed/video-one', 'https://www.youtube-nocookie.com/embed/video-one?autoplay=1&rel=0'],
    ['https://vimeo.com/123456', 'https://player.vimeo.com/video/123456?dnt=1&autoplay=1'],
  ])('uses provider privacy options for %s without requiring analytics consent', (videoId, expectedUrl) => {
    render(<BunnyPlayer videoId={videoId} autoplay />);
    expect(screen.getByTitle('วิดีโอตัวอย่างหลักสูตร').getAttribute('src')).toBe(expectedUrl);
    expect(connectBunnyPlayer).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('connects only Bunny embeds and cleans up when the lesson URL changes', async () => {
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
    fireEvent.load(screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง'));
    await waitFor(() => expect(connectBunnyPlayer).toHaveBeenCalledTimes(2));
    expect(connectBunnyPlayer).toHaveBeenCalledWith(expect.objectContaining({
      frame: expect.objectContaining({
        src: 'https://iframe.mediadelivery.net/embed/123/video-one',
      }),
      resumeAtSeconds: 42,
      callbacks: expect.any(Object),
    }));
    expect(screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง')).toBeTruthy();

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

  it('turns trusted player errors into an inline reload action', async () => {
    vi.mocked(connectBunnyPlayer).mockReturnValue({ disconnect: vi.fn() });
    render(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one"
        lessonTitle="บทที่หนึ่ง"
      />,
    );
    fireEvent.load(screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง'));
    await waitFor(() => expect(connectBunnyPlayer).toHaveBeenCalledTimes(2));
    const input = vi.mocked(connectBunnyPlayer).mock.calls.at(-1)![0];

    act(() => input.callbacks.onError?.());
    const retry = screen.getByRole('button', { name: 'ลองโหลดวิดีโออีกครั้ง' });
    const firstFrame = screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง');
    fireEvent.click(retry);
    expect(screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง')).not.toBe(firstFrame);
  });

  it('does not lazy-load the primary lesson video iframe', () => {
    vi.mocked(connectBunnyPlayer).mockReturnValue({ disconnect: vi.fn() });
    render(
      <BunnyPlayer
        videoId="https://iframe.mediadelivery.net/embed/123/video-one"
        lessonTitle="บทที่หนึ่ง"
      />,
    );

    const frame = screen.getByTitle('วิดีโอบทเรียน บทที่หนึ่ง');
    expect(frame.getAttribute('loading')).toBeNull();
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
