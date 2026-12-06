/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/auth/AuthShell', () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import { metadata as resetPasswordMetadata } from '@/app/reset-password/layout';
import ResetPasswordPage from '@/app/reset-password/page';
import ResetPasswordForm from '@/components/auth/ResetPasswordForm';

const VALID_TOKEN = 'a'.repeat(64);
const FALLBACK_TOKEN = 'b'.repeat(64);

describe('ResetPasswordForm', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/reset-password');
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/reset-password');
  });

  it('shows a dedicated missing-link state without rendering password fields', () => {
    render(<ResetPasswordForm forgotPasswordHref={'/forgot-password'} loginHref={'/login'} successLoginHref={'/login?reason=password-reset'} />);

    expect(screen.getByText('ลิงก์ไม่สมบูรณ์')).toBeTruthy();
    expect(screen.queryAllByLabelText(/รหัสผ่านใหม่/)).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'ขอลิงก์ใหม่' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'กลับไปหน้าเข้าสู่ระบบ' })).toBeTruthy();
  });

  it('reads a 64-hex token from the URL fragment, scrubs history while preserving safe callbackUrl, and survives StrictMode', async () => {
    window.history.replaceState(null, '', `/reset-password?callbackUrl=%2Fcourses%2Freact#token=${VALID_TOKEN}`);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ message: 'ตั้งรหัสผ่านใหม่สำเร็จ' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <StrictMode>
        <ResetPasswordForm
          forgotPasswordHref={'/forgot-password?callbackUrl=%2Fcourses%2Freact'}
          loginHref={'/login?callbackUrl=%2Fcourses%2Freact'}
          successLoginHref={'/login?callbackUrl=%2Fcourses%2Freact&reason=password-reset'}
        />
      </StrictMode>,
    );

    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('?callbackUrl=%2Fcourses%2Freact');
    expect(screen.getByLabelText('รหัสผ่านใหม่')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), { target: { value: 'NewPassphrase123!' } });
    fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), { target: { value: 'NewPassphrase123!' } });
    fireEvent.submit(screen.getByLabelText('รหัสผ่านใหม่').closest('form')!);

    await waitFor(() => {
      expect(screen.getByText('ตั้งรหัสผ่านใหม่แล้ว')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/reset-password/confirm', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' }),
    }));
  });

  it('falls back to legacy ?token= links, scrubs the token from query string, and drops unsafe callbackUrl', async () => {
    window.history.replaceState(null, '', `/reset-password?token=${FALLBACK_TOKEN}&callbackUrl=https%3A%2F%2Fevil.example`);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ message: 'ตั้งรหัสผ่านใหม่สำเร็จ' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ResetPasswordForm forgotPasswordHref={'/forgot-password'} loginHref={'/login'} successLoginHref={'/login?reason=password-reset'} />);

    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');
    fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), { target: { value: 'NewPassphrase123!' } });
    fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), { target: { value: 'NewPassphrase123!' } });
    fireEvent.submit(screen.getByLabelText('รหัสผ่านใหม่').closest('form')!);

    await waitFor(() => {
      expect(screen.getByText('ตั้งรหัสผ่านใหม่แล้ว')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/reset-password/confirm', expect.objectContaining({
      body: JSON.stringify({ token: FALLBACK_TOKEN, newPassword: 'NewPassphrase123!' }),
    }));
  });

  it('prefers #token over ?token when both are present and scrubs both', async () => {
    window.history.replaceState(null, '', `/reset-password?token=${FALLBACK_TOKEN}&callbackUrl=%2Fdashboard#token=${VALID_TOKEN}`);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ message: 'ตั้งรหัสผ่านใหม่สำเร็จ' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ResetPasswordForm forgotPasswordHref={'/forgot-password'} loginHref={'/login'} successLoginHref={'/login?reason=password-reset'} />);

    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('?callbackUrl=%2Fdashboard');

    fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), { target: { value: 'NewPassphrase123!' } });
    fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), { target: { value: 'NewPassphrase123!' } });
    fireEvent.submit(screen.getByLabelText('รหัสผ่านใหม่').closest('form')!);

    await waitFor(() => {
      expect(screen.getByText('ตั้งรหัสผ่านใหม่แล้ว')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/reset-password/confirm', expect.objectContaining({
      body: JSON.stringify({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' }),
    }));
  });

  it.each([
    `/reset-password#token=short-token`,
    `/reset-password#token=${'A'.repeat(64)}`,
    `/reset-password?token=${'g'.repeat(64)}`,
  ])('rejects non-64-hex token in %s and scrubs the browser URL', (url) => {
    window.history.replaceState(null, '', url);

    render(<ResetPasswordForm forgotPasswordHref={'/forgot-password'} loginHref={'/login'} successLoginHref={'/login?reason=password-reset'} />);

    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('');
    expect(screen.getByText('ลิงก์ไม่สมบูรณ์')).toBeTruthy();
    expect(screen.queryAllByLabelText(/รหัสผ่านใหม่/)).toHaveLength(0);
  });

  it('configures no-referrer metadata and never serializes query tokens in SSR HTML', async () => {
    expect(resetPasswordMetadata.referrer).toBe('no-referrer');
    expect(resetPasswordMetadata.robots).toEqual({ index: false, follow: false });

    const pageElement = await ResetPasswordPage({
      searchParams: Promise.resolve({
        token: VALID_TOKEN,
        callbackUrl: '/courses/typescript-foundations',
      } as never),
    });
    const html = renderToStaticMarkup(pageElement);
    expect(html).not.toContain(VALID_TOKEN);
  });

  it('replaces the form with one safe invalid-link state after token rejection', async () => {
    window.history.replaceState(null, '', `/reset-password#token=${VALID_TOKEN}`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: vi.fn().mockResolvedValue({
        kind: 'invalid_or_expired_link',
        error: 'ลิงก์นี้ใช้ไม่ได้แล้ว',
      }),
    }));
    render(<ResetPasswordForm forgotPasswordHref={'/forgot-password'} loginHref={'/login'} successLoginHref={'/login?reason=password-reset'} />);

    fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), {
      target: { value: 'NewPassphrase123!' },
    });
    fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), {
      target: { value: 'NewPassphrase123!' },
    });
    fireEvent.submit(screen.getByLabelText('รหัสผ่านใหม่').closest('form')!);

    await waitFor(() => {
      expect(screen.getByText('ลิงก์นี้ใช้ไม่ได้แล้ว')).toBeTruthy();
    });
    expect(screen.queryAllByLabelText(/รหัสผ่านใหม่/)).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'ขอลิงก์ใหม่' })).toBeTruthy();
  });

  it('controls password and confirmation visibility independently', () => {
    window.history.replaceState(null, '', `/reset-password#token=${VALID_TOKEN}`);
    render(<ResetPasswordForm forgotPasswordHref={'/forgot-password'} loginHref={'/login'} successLoginHref={'/login?reason=password-reset'} />);

    const password = screen.getByLabelText('รหัสผ่านใหม่') as HTMLInputElement;
    const confirmation = screen.getByLabelText('ยืนยันรหัสผ่านใหม่') as HTMLInputElement;
    fireEvent.click(screen.getByRole('button', { name: 'แสดงรหัสผ่าน' }));

    expect(password.type).toBe('text');
    expect(confirmation.type).toBe('password');
  });

  it('requires a fresh sign-in after success while preserving the safe destination', async () => {
    window.history.replaceState(null, '', `/reset-password?callbackUrl=%2Fcourses%2Ftypescript-foundations#token=${VALID_TOKEN}`);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ message: 'ตั้งรหัสผ่านใหม่สำเร็จ' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<ResetPasswordForm forgotPasswordHref={'/forgot-password?callbackUrl=%2Fcourses%2Ftypescript-foundations'} loginHref={'/login?callbackUrl=%2Fcourses%2Ftypescript-foundations'} successLoginHref={'/login?callbackUrl=%2Fcourses%2Ftypescript-foundations&reason=password-reset'} />);

    fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), {
      target: { value: 'NewPassphrase123!' },
    });
    fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), {
      target: { value: 'NewPassphrase123!' },
    });
    fireEvent.submit(screen.getByLabelText('รหัสผ่านใหม่').closest('form')!);

    await waitFor(() => {
      expect(screen.getByText('ตั้งรหัสผ่านใหม่แล้ว')).toBeTruthy();
    });
    expect(screen.getByText('เพื่อความปลอดภัย กรุณาเข้าสู่ระบบอีกครั้ง')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ไปหน้าเข้าสู่ระบบ' }).getAttribute('href')).toBe(
      '/login?callbackUrl=%2Fcourses%2Ftypescript-foundations&reason=password-reset',
    );
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/reset-password/confirm', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ token: VALID_TOKEN, newPassword: 'NewPassphrase123!' }),
    }));
  });

  it('shows the password checklist and focuses the first invalid field before sending', () => {
    window.history.replaceState(null, '', `/reset-password#token=${VALID_TOKEN}`);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<ResetPasswordForm forgotPasswordHref={'/forgot-password'} loginHref={'/login'} successLoginHref={'/login?reason=password-reset'} />);

    const password = screen.getByLabelText('รหัสผ่านใหม่') as HTMLInputElement;
    const confirmation = screen.getByLabelText('ยืนยันรหัสผ่านใหม่') as HTMLInputElement;
    fireEvent.change(password, { target: { value: 'alllowercase' } });
    fireEvent.change(confirmation, { target: { value: 'alllowercase' } });
    fireEvent.submit(password.closest('form')!);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(password);
    expect(password.closest('form')?.noValidate).toBe(true);
    expect(screen.getByText('ยาว 15–128 ตัวอักษร')).toBeTruthy();
    expect(screen.getByText('ใช้รหัสผ่านยาว 15–128 ตัวอักษร')).toBeTruthy();
  });
});
