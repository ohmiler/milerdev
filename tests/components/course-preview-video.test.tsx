// @vitest-environment jsdom

import { useEffect } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoursePreviewVideo from '@/components/course/CoursePreviewVideo';

const playerStopped = vi.hoisted(() => vi.fn());
const playerProps = vi.hoisted(() => vi.fn());

vi.mock('@/components/video/BunnyPlayer', () => ({
  default: function MockPlayer(props: {
    videoId: string;
    autoplay?: boolean;
    mode?: 'lesson' | 'preview';
    onRetry?: () => void | Promise<void>;
  }) {
    playerProps(props);
    useEffect(() => () => playerStopped(), []);
    return (
      <div>
        <iframe title="Preview player" src={props.videoId} />
        {props.onRetry && (
          <button type="button" onClick={() => void props.onRetry?.()}>
            Trigger retry
          </button>
        )}
      </div>
    );
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('course preview video', () => {
  it('opens on keyboard activation, focuses close, and stops playback on Escape', async () => {
    const user = userEvent.setup();
    render(<CoursePreviewVideo previewVideoUrl="https://example.com/preview" />);
    const trigger = screen.getByRole('button', { name: 'ดูวิดีโอตัวอย่างคอร์ส' });
    expect(screen.queryByTitle('Preview player')).toBeNull();
    trigger.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'วิดีโอตัวอย่างคอร์ส' });
    const close = screen.getByRole('button', { name: 'ปิดตัวอย่าง' });
    await waitFor(() => expect(document.activeElement).toBe(close));
    expect(dialog.contains(screen.getByTitle('Preview player'))).toBe(true);
    expect(playerProps).toHaveBeenCalledWith(expect.objectContaining({
      videoId: 'https://example.com/preview',
      autoplay: true,
      mode: 'preview',
    }));
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(screen.queryByTitle('Preview player')).toBeNull();
    expect(playerStopped).toHaveBeenCalledOnce();
  });

  it('closes through the visible control and can open a fresh player again', async () => {
    const user = userEvent.setup();
    render(<CoursePreviewVideo previewVideoUrl="https://example.com/preview" />);
    const trigger = screen.getByRole('button', { name: 'ดูวิดีโอตัวอย่างคอร์ส' });
    await user.click(trigger);
    await user.click(await screen.findByRole('button', { name: 'ปิดตัวอย่าง' }));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(screen.queryByTitle('Preview player')).toBeNull();
    expect(playerStopped).toHaveBeenCalledOnce();
    await user.click(trigger);
    expect(await screen.findByTitle('Preview player')).toBeTruthy();
  });

  it('renders nothing when previewVideoUrl is blank or whitespace-only', () => {
    const { container } = render(<CoursePreviewVideo previewVideoUrl="   " courseSlug="nextjs" />);
    expect(container.firstChild).toBeNull();
  });

  it('keeps inset keyboard focus styling, removes duplicate header padding, and bounds dialog width on short screens', async () => {
    const user = userEvent.setup();
    render(<CoursePreviewVideo previewVideoUrl="https://youtu.be/dQw4w9WgXcQ" courseSlug="nextjs" />);

    const trigger = screen.getByRole('button', { name: 'ดูวิดีโอตัวอย่างคอร์ส' });
    expect(trigger.className).toContain('focus-visible:ring-inset');
    expect(trigger.className).toContain('focus-visible:ring-offset-0');
    expect(trigger.className).toContain('rounded-[inherit]');
    expect(trigger.innerHTML).toContain('text-navy-foreground');
    expect(trigger.innerHTML).toContain('group-focus-visible:ring-link-inverse');

    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'วิดีโอตัวอย่างคอร์ส' });
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    const header = dialog.querySelector('[data-slot="dialog-header"]');

    expect(header?.className).toContain('pr-0');
    expect(header?.className).not.toContain('pr-10');
    expect(dialog.className).toContain('max(20rem,calc((100dvh-10rem)*16/9))');
    expect(dialog.className).toContain('inset-0');
    expect(dialog.className).toContain('m-auto');
    expect(dialog.className).not.toContain('-translate-x-1/2');
    expect(dialog.className).not.toContain('data-open:zoom-in-95');
    expect(overlay?.className).toContain('bg-navy/75');
    expect(overlay?.className).not.toContain('backdrop-blur');
    expect(dialog.querySelector('.aspect-video.overflow-hidden.bg-navy')).toBeTruthy();
  });

  it('refreshes an expiring Bunny signed URL when opening the modal', async () => {
    const user = userEvent.setup();
    const expiredSeconds = Math.floor(Date.now() / 1000) - 60;
    const freshSeconds = Math.floor(Date.now() / 1000) + 3600;
    const expiredUrl = `https://iframe.mediadelivery.net/embed/592809/b7bdef9b-1234-4567-89ab-cdef01234567?token=old&expires=${expiredSeconds}`;
    const freshUrl = `https://iframe.mediadelivery.net/embed/592809/b7bdef9b-1234-4567-89ab-cdef01234567?token=fresh&expires=${freshSeconds}`;

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ previewVideoUrl: freshUrl }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<CoursePreviewVideo previewVideoUrl={expiredUrl} courseSlug="nextjs-course" />);
    await user.click(screen.getByRole('button', { name: 'ดูวิดีโอตัวอย่างคอร์ส' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/courses/nextjs-course/preview-video',
        { cache: 'no-store' },
      );
      expect(screen.getByTitle('Preview player').getAttribute('src')).toBe(freshUrl);
    });
  });

  it('reuses a fresh Bunny signed URL on open and refreshes it when the visitor retries playback', async () => {
    const user = userEvent.setup();
    const freshSeconds = Math.floor(Date.now() / 1000) + 3600;
    const initialUrl = `https://iframe.mediadelivery.net/embed/592809/b7bdef9b-1234-4567-89ab-cdef01234567?token=initial&expires=${freshSeconds}`;
    const refreshedUrl = `https://iframe.mediadelivery.net/embed/592809/b7bdef9b-1234-4567-89ab-cdef01234567?token=retried&expires=${freshSeconds + 300}`;

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ previewVideoUrl: refreshedUrl }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<CoursePreviewVideo previewVideoUrl={initialUrl} courseSlug="nextjs-course" />);
    await user.click(screen.getByRole('button', { name: 'ดูวิดีโอตัวอย่างคอร์ส' }));

    const iframe = await screen.findByTitle('Preview player');
    expect(iframe.getAttribute('src')).toBe(initialUrl);
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Trigger retry' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(screen.getByTitle('Preview player').getAttribute('src')).toBe(refreshedUrl);
    });
  });

  it('does not attach a signed-URL refresh handler for non-Bunny embeds', async () => {
    const user = userEvent.setup();
    render(<CoursePreviewVideo previewVideoUrl="https://youtu.be/dQw4w9WgXcQ" courseSlug="nextjs-course" />);
    await user.click(screen.getByRole('button', { name: 'ดูวิดีโอตัวอย่างคอร์ส' }));

    await screen.findByTitle('Preview player');
    expect(screen.queryByRole('button', { name: 'Trigger retry' })).toBeNull();
  });
});
