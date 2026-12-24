// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginForm from '@/components/auth/LoginForm';
import type { SafeAuthReturnPath } from '@/lib/auth/safe-auth-return';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  searchParams: new URLSearchParams(),
  signIn: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  useSearchParams: () => mocks.searchParams,
}));

vi.mock('@/lib/auth-client', () => ({
  signIn: mocks.signIn,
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

describe('LoginForm credentials error handling', () => {
  async function submitCredentials() {
    const user = userEvent.setup();
    render(
      <LoginForm
        returnTo={'/dashboard' as SafeAuthReturnPath}
        registerHref="/register"
        forgotPasswordHref="/forgot-password"
      />,
    );
    await user.type(screen.getByRole('textbox', { name: /อีเมล/ }), 'member@example.test');
    await user.type(screen.getByLabelText(/^รหัสผ่าน/), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }));
    return (await screen.findByRole('alert')).textContent;
  }

  it('says the email or password is wrong only when the server refused them', async () => {
    mocks.signIn.mockResolvedValue({ ok: false, error: 'CredentialsSignin', status: 401 });
    expect(await submitCredentials()).toContain('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  });

  it.each([
    [429, 'ส่งคำขอถี่เกินไป'],
    [500, 'ระบบขัดข้องชั่วคราว'],
    [503, 'ระบบขัดข้องชั่วคราว'],
  ])('does not blame the password for HTTP %i', async (status, message) => {
    mocks.signIn.mockResolvedValue({ ok: false, error: 'CredentialsSignin', status });
    const alert = await submitCredentials();
    expect(alert).toContain(message);
    expect(alert).not.toContain('รหัสผ่านไม่ถูกต้อง');
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
