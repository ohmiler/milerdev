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

import { SessionProvider, signIn, useSession } from '@/lib/auth-client';
import type { AppSession } from '@/lib/auth/types';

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
  const { data, status } = useSession();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="user-id">{data?.user.id ?? 'none'}</span>
    </div>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

  it('settles initial loading state to unauthenticated if the initial session request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('offline')));

    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status').textContent).toBe('unauthenticated');
      expect(screen.getByTestId('user-id').textContent).toBe('none');
    });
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
