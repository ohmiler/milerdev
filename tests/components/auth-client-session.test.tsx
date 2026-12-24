// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const socialSignIn = vi.hoisted(() => vi.fn());
const clientSignOut = vi.hoisted(() => vi.fn());

vi.mock('better-auth/react', () => ({
  createAuthClient: () => ({
    signIn: { social: socialSignIn },
    signOut: clientSignOut,
  }),
}));

import { SESSION_REQUEST_TIMEOUT_MS, SessionProvider, signIn, useSession } from '@/lib/auth-client';
import type { AppSession } from '@/lib/auth/types';
import { neverAnswers, waitMs } from '../fixtures/silent-server';

const memberSession: AppSession = {
  user: {
    id: 'member-1',
    email: 'member@example.test',
    name: 'สมาชิกทดสอบ',
    role: 'student',
  },
  expires: '2026-12-31T00:00:00.000Z',
};

function SessionProbe() {
  const { data, status, update } = useSession();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="user-id">{data?.user.id ?? 'none'}</span>
      <button type="button" onClick={() => void update()}>ตรวจสอบอีกครั้ง</button>
    </div>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
const failed = (status = 500) => ({ ok: false, status, json: async () => ({ error: 'server error' }) }) as Response;
const shown = (id: string) => screen.getByTestId(id).textContent;

describe('SessionProvider focus revalidation resilience', () => {
  it('preserves an authenticated session when window.focus encounters HTTP 500 or network error', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ error: 'server error' }) } as Response)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <SessionProvider session={memberSession}>
        <SessionProbe />
      </SessionProvider>,
    );

    expect(screen.getByTestId('status').textContent).toBe('authenticated');
    expect(screen.getByTestId('user-id').textContent).toBe('member-1');

    await act(async () => {
      fireEvent(window, new Event('focus'));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('status').textContent).toBe('authenticated');
    expect(screen.getByTestId('user-id').textContent).toBe('member-1');

    await act(async () => {
      fireEvent(window, new Event('focus'));
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('status').textContent).toBe('authenticated');
    expect(screen.getByTestId('user-id').textContent).toBe('member-1');
  });

  it('transitions to unauthenticated on a confirmed 200 null or 401 response', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => null } as Response);
    vi.stubGlobal('fetch', fetchMock);

    render(
      <SessionProvider session={memberSession}>
        <SessionProbe />
      </SessionProvider>,
    );

    await act(async () => {
      fireEvent(window, new Event('focus'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('status').textContent).toBe('unauthenticated');
      expect(screen.getByTestId('user-id').textContent).toBe('none');
    });
  });

  it('transitions to unauthenticated on a confirmed 401 response', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) } as Response);
    vi.stubGlobal('fetch', fetchMock);

    render(
      <SessionProvider session={memberSession}>
        <SessionProbe />
      </SessionProvider>,
    );

    await act(async () => {
      fireEvent(window, new Event('focus'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('status').textContent).toBe('unauthenticated');
      expect(screen.getByTestId('user-id').textContent).toBe('none');
    });
  });
});

// A learner whose session could not be read must never be treated as a guest: the course page would
// offer them a course they already own.
describe('SessionProvider when the first session answer does not arrive', () => {
  function renderProvider() {
    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );
  }

  it('recovers by itself when the server fails once', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(failed()).mockResolvedValue(ok(memberSession));
    vi.stubGlobal('fetch', fetchMock);

    renderProvider();
    await waitMs(5_000);

    expect(shown('status')).toBe('authenticated');
    expect(shown('user-id')).toBe('member-1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['HTTP 500', () => Promise.resolve(failed())],
    ['a network error', () => Promise.reject(new TypeError('offline'))],
  ])('reports an error, not a signed-out visitor, when %s persists', async (_name, answer) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(answer);
    vi.stubGlobal('fetch', fetchMock);

    renderProvider();
    await waitMs(0);
    expect(shown('status')).toBe('loading');
    await waitMs(5_000);

    expect(shown('status')).toBe('error');
    // The retries stop, so a struggling server is not asked again and again.
    await waitMs(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('stops waiting for a server that never answers', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(neverAnswers));

    renderProvider();
    await waitMs(SESSION_REQUEST_TIMEOUT_MS - 1);
    expect(shown('status')).toBe('loading');
    await waitMs(1);

    expect(shown('status')).toBe('error');
  });

  it('checks again on request, and accepts a confirmed guest', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(failed());
    vi.stubGlobal('fetch', fetchMock);
    renderProvider();
    await waitMs(5_000);

    let answer: (response: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { answer = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'ตรวจสอบอีกครั้ง' }));
    await waitMs(0);
    expect(shown('status')).toBe('loading');
    answer(ok(null));
    await waitMs(0);

    expect(shown('status')).toBe('unauthenticated');
  });

  it('does not keep calling a visitor a guest when the check after signing in fails', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(ok(null));
    vi.stubGlobal('fetch', fetchMock);
    renderProvider();
    await waitMs(0);
    expect(shown('status')).toBe('unauthenticated');

    fetchMock.mockResolvedValueOnce(ok({ ok: true })).mockResolvedValue(failed());
    await signIn('credentials', { email: 'member@example.test', password: 'synthetic', redirect: false });
    await waitMs(5_000);

    expect(shown('status')).toBe('error');
  });
});

describe('credentials sign-in result', () => {
  it.each([401, 429, 500, 503])('carries HTTP %i so the form can tell a wrong password from an outage', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(failed(status)));

    expect(await signIn('credentials', { email: 'member@example.test', password: 'synthetic', redirect: false }))
      .toMatchObject({ ok: false, status });
  });
});

describe('Google OAuth errorCallbackURL', () => {
  it('passes /login without hardcoding OAuthAccountNotLinked and preserves safe return paths', async () => {
    socialSignIn.mockResolvedValue({ data: null, error: null });

    await signIn('google', { callbackUrl: '/dashboard' });
    expect(socialSignIn).toHaveBeenNthCalledWith(1, {
      provider: 'google',
      callbackURL: '/dashboard',
      errorCallbackURL: '/login',
    });

    await signIn('google', { callbackUrl: '/courses/typescript' });
    expect(socialSignIn).toHaveBeenNthCalledWith(2, {
      provider: 'google',
      callbackURL: '/courses/typescript',
      errorCallbackURL: '/login?callbackUrl=%2Fcourses%2Ftypescript',
    });

    await signIn('google', { callbackUrl: '//evil.example' });
    expect(socialSignIn).toHaveBeenNthCalledWith(3, {
      provider: 'google',
      callbackURL: '//evil.example',
      errorCallbackURL: '/login',
    });
  });
});
