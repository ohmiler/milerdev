// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RegisterForm from '@/components/auth/RegisterForm';
import VerifyEmailForm from '@/components/auth/VerifyEmailForm';
import { resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';
const mocks = vi.hoisted(() => ({ signIn: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('@/lib/auth-client', () => ({ signIn: mocks.signIn }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));

beforeEach(() => { vi.clearAllMocks(); window.history.replaceState(null, '', '/verify-email'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const verification = () => render(<StrictMode><VerifyEmailForm registerHref="/register" loginHref="/login" /></StrictMode>);
describe('email verification UI', () => {
  it('requests email first without creating a credentials session and offers a throttled resend', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ retryAfterSeconds: 60 }) });
    vi.stubGlobal('fetch', fetchMock);
    const view = render(<RegisterForm returnTo={resolveSafeAuthReturn('/courses').pathname} loginHref="/login" forgotPasswordHref="/forgot-password" />);
    expect(view.queryByLabelText('รหัสผ่าน')).toBeNull();
    fireEvent.change(view.getByLabelText('อีเมล'), { target: { value: 'owner@example.test' } });
    fireEvent.click(view.getByRole('button', { name: 'ส่งลิงก์ยืนยันอีเมล' }));
    await waitFor(() => expect(view.getByText('ตรวจอีเมลของคุณ')).toBeTruthy());
    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/register', expect.objectContaining({ body: JSON.stringify({ email: 'owner@example.test', callbackUrl: '/courses' }) }));
    // Neutral: the page neither says whether the address has an account nor repeats it.
    expect(view.queryByText(/owner@example\.test/)).toBeNull();
    const resend = view.getByRole('button', { name: /ส่งอีกครั้งได้ใน/ }) as HTMLButtonElement;
    expect(resend.disabled).toBe(true);
    fireEvent.click(resend);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  const fillAndSubmit = (view: ReturnType<typeof verification>) => {
    fireEvent.change(view.getByLabelText('ชื่อ-นามสกุล'), { target: { value: 'Mailbox Owner' } });
    fireEvent.change(view.getByLabelText('รหัสผ่าน', { exact: true }), { target: { value: 'OwnerPassword1!' } });
    fireEvent.change(view.getByLabelText('ยืนยันรหัสผ่าน'), { target: { value: 'OwnerPassword1!' } });
    fireEvent.click(view.getByRole('button', { name: 'สร้างบัญชีและเข้าสู่ระบบ' }));
  };
  const confirmed = { loginHref: '/login?callbackUrl=%2Fbundles%2Ffull-stack', returnTo: '/bundles/full-stack', email: 'owner@example.test' };

  it('does not confirm on GET, then signs the new member in with the password they chose and continues', async () => {
    const token = 'a'.repeat(64);
    window.history.replaceState(null, '', '/verify-email#token=' + token);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => confirmed });
    vi.stubGlobal('fetch', fetchMock);
    mocks.signIn.mockResolvedValue({ ok: true, error: undefined });
    const view = verification();
    expect(window.location.hash).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
    fillAndSubmit(view);
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/bundles/full-stack'));
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/register/confirm', expect.objectContaining({ body: JSON.stringify({ token, name: 'Mailbox Owner', password: 'OwnerPassword1!' }) }));
    // Confirmation came first; the sign-in is the ordinary credentials one, with the token-bound email.
    expect(mocks.signIn).toHaveBeenCalledTimes(1);
    expect(mocks.signIn).toHaveBeenCalledWith('credentials', { email: 'owner@example.test', password: 'OwnerPassword1!', redirect: false });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('keeps the account and offers the sign-in link when signing in afterwards fails', async () => {
    window.history.replaceState(null, '', '/verify-email#token=' + 'c'.repeat(64));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => confirmed }));
    mocks.signIn.mockResolvedValue({ ok: false, error: 'CredentialsSignin' });
    const view = verification();
    fillAndSubmit(view);
    await waitFor(() => expect(view.getByText('ยืนยันอีเมลและสร้างบัญชีแล้ว')).toBeTruthy());
    expect(view.getByRole('link', { name: 'เข้าสู่ระบบ' }).getAttribute('href')).toBe('/login?callbackUrl=%2Fbundles%2Ffull-stack');
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('does not sign in toward a destination that is not a path on this site', async () => {
    window.history.replaceState(null, '', '/verify-email#token=' + 'd'.repeat(64));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...confirmed, returnTo: '//evil.test' }) }));
    const view = verification();
    fillAndSubmit(view);
    await waitFor(() => expect(view.getByText('ยืนยันอีเมลและสร้างบัญชีแล้ว')).toBeTruthy());
    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it('offers a new link when no valid fragment exists', () => {
    const view = verification();
    expect(view.getByText('กรุณาเปิดลิงก์จากอีเมล')).toBeTruthy();
    expect(view.queryByLabelText('รหัสผ่าน')).toBeNull();
    expect(view.getByRole('link', { name: 'ขอลิงก์ยืนยันใหม่' })).toBeTruthy();
  });
  it('keeps retry/recovery available when the token is expired or confirmation fails', async () => {
    window.history.replaceState(null, '', '/verify-email#token=' + 'b'.repeat(64));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ kind: 'invalid_or_expired_link' }) }));
    const view = verification();
    fireEvent.change(view.getByLabelText('ชื่อ-นามสกุล'), { target: { value: 'Owner' } });
    for (const label of ['รหัสผ่าน', 'ยืนยันรหัสผ่าน']) fireEvent.change(view.getByLabelText(label, { exact: true }), { target: { value: 'OwnerPassword1!' } });
    fireEvent.click(view.getByRole('button', { name: 'สร้างบัญชีและเข้าสู่ระบบ' }));
    await waitFor(() => expect(view.getByRole('alert').textContent).toContain('ไม่สามารถยืนยันได้'));
    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(view.getByRole('link', { name: 'ขอลิงก์ยืนยันใหม่' })).toBeTruthy();
  });
});
