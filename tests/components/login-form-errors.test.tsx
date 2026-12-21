// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginForm from '@/components/auth/LoginForm';
import type { SafeAuthReturnPath } from '@/lib/auth/safe-auth-return';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  searchParams: new URLSearchParams(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  useSearchParams: () => mocks.searchParams,
}));

vi.mock('@/lib/auth-client', () => ({
  signIn: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.searchParams = new URLSearchParams();
});

afterEach(() => {
  cleanup();
});

describe('LoginForm OAuth error handling', () => {
  it('shows a neutral cancellation message for access_denied without instructing a password reset', () => {
    mocks.searchParams = new URLSearchParams('error=access_denied');
    render(
      <LoginForm
        returnTo={'/dashboard' as SafeAuthReturnPath}
        registerHref="/register"
        forgotPasswordHref="/forgot-password"
      />,
    );

    expect(screen.getByText(/ยกเลิกการเข้าสู่ระบบด้วย Google แล้ว/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'ตั้งรหัสผ่านใหม่ผ่านอีเมล' })).toBeNull();
  });

  it.each(['OAuthAccountNotLinked', 'account_not_linked', 'unable_to_link_account'] as const)(
    'shows account-linking password recovery guidance for %s',
    (code) => {
      mocks.searchParams = new URLSearchParams(`error=${code}`);
      render(
        <LoginForm
          returnTo={'/courses/typescript' as SafeAuthReturnPath}
          registerHref="/register?callbackUrl=%2Fcourses%2Ftypescript"
          forgotPasswordHref="/forgot-password?callbackUrl=%2Fcourses%2Ftypescript"
        />,
      );

      expect(screen.getByText(/ยังไม่สามารถเชื่อม Google กับบัญชีเดิมได้/)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'ตั้งรหัสผ่านใหม่ผ่านอีเมล' }).getAttribute('href')).toBe(
        '/forgot-password?callbackUrl=%2Fcourses%2Ftypescript',
      );
    },
  );
});
