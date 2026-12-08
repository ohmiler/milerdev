/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PasswordSettingsForm from '@/components/settings/PasswordSettingsForm';

const mocks = vi.hoisted(() => ({ signOut: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }) }));

vi.mock('@/lib/auth-client', () => ({ signOut: mocks.signOut }));

describe('PasswordSettingsForm fresh sign-in', () => {
  beforeEach(() => { mocks.signOut.mockReset(); mocks.replace.mockReset(); mocks.refresh.mockReset(); });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([false, true])('requires fresh sign-in after success even if sign-out fails (%s)', async (signOutFails) => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ message: 'เปลี่ยนรหัสผ่านสำเร็จ' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    if (signOutFails) mocks.signOut.mockRejectedValue(new Error('offline'));
    else mocks.signOut.mockResolvedValue(undefined);

    render(<PasswordSettingsForm hasPassword />);
    fireEvent.click(screen.getByRole('button', { name: /เปลี่ยนรหัสผ่าน/ }));

    fireEvent.change(screen.getByLabelText('รหัสผ่านปัจจุบัน'), {
      target: { value: 'CurrentPassword1' },
    });
    fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), {
      target: { value: 'NewPassphrase123!' },
    });
    fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), {
      target: { value: 'NewPassphrase123!' },
    });
    fireEvent.submit(screen.getByLabelText('รหัสผ่านใหม่').closest('form')!);

    await waitFor(() => {
      expect(mocks.signOut).toHaveBeenCalledWith({
        redirect: false,
      });
    });
    if (!signOutFails) expect(mocks.replace).toHaveBeenCalledWith('/login?reason=password-changed');
    else expect(mocks.replace).not.toHaveBeenCalled();
    expect(await screen.findByRole('link', { name: 'เข้าสู่ระบบใหม่' })).toBeTruthy();
    expect(screen.queryByLabelText('รหัสผ่านใหม่')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/change-password', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        currentPassword: 'CurrentPassword1',
        newPassword: 'NewPassphrase123!',
      }),
    }));
  });
});
