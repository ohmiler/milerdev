// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navigationMocks = vi.hoisted(() => ({
  pathname: '/',
  sessionResult: {
    data: null as null | {
      user: { id: string; name: string; email: string; role: string };
      expires: string;
    },
    status: 'unauthenticated' as 'loading' | 'authenticated' | 'unauthenticated' | 'error',
    update: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({ usePathname: () => navigationMocks.pathname }));
vi.mock('@/lib/auth-client', () => ({ useSession: () => navigationMocks.sessionResult }));

import type { AppSession as Session } from '@/lib/auth/types';
import PublicNavigationBar from '@/components/layout/PublicNavigationBar';

function renderNavigation(initialSession?: Session | null) {
  return render(
    <>
      <PublicNavigationBar initialSession={initialSession} onRequestLogout={vi.fn()} />
      <main id="main-content" tabIndex={-1}>เนื้อหาหลัก</main>
    </>,
  );
}

describe('public navigation model adapters', () => {
  beforeEach(() => {
    navigationMocks.pathname = '/';
    navigationMocks.sessionResult.data = null;
    navigationMocks.sessionResult.status = 'unauthenticated';
  });

  afterEach(() => {
    cleanup();
  });

  it('supports keyboard skip-to-main and returns focus after closing the mobile Sheet', async () => {
    const user = userEvent.setup();
    renderNavigation();

    await user.tab();
    const skipLink = screen.getByRole('link', { name: 'ข้ามไปเนื้อหาหลัก' });
    expect(document.activeElement).toBe(skipLink);
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(screen.getByRole('main'));

    const trigger = screen.getByRole('button', { name: 'เปิดเมนูหลัก' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('keeps mobile loading distinct from guest actions', async () => {
    navigationMocks.sessionResult.status = 'loading';
    const user = userEvent.setup();
    renderNavigation();

    await user.click(screen.getByRole('button', { name: 'เปิดเมนูหลัก' }));
    expect(await screen.findByLabelText('กำลังโหลดเมนูบัญชี')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'เข้าสู่ระบบ' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'สมัครสมาชิก' })).toBeNull();
  });

  it('offers to load the account again, not to sign in, when the session could not be read', async () => {
    navigationMocks.sessionResult.status = 'error';
    navigationMocks.sessionResult.update.mockClear();
    const user = userEvent.setup();
    renderNavigation();

    expect(screen.queryByRole('link', { name: 'เข้าสู่ระบบ' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'โหลดบัญชีอีกครั้ง' }));
    expect(navigationMocks.sessionResult.update).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'เปิดเมนูหลัก' }));
    const menu = within(await screen.findByRole('dialog'));
    expect(menu.queryByRole('link', { name: 'เข้าสู่ระบบ' })).toBeNull();
    expect(menu.queryByRole('link', { name: 'สมัครสมาชิก' })).toBeNull();
    await user.click(menu.getByRole('button', { name: 'โหลดบัญชีอีกครั้ง' }));
    expect(navigationMocks.sessionResult.update).toHaveBeenCalledTimes(2);
  });

  it('keeps the account the server rendered when the browser could not read the session', () => {
    navigationMocks.sessionResult.status = 'error';
    renderNavigation(null);

    expect(screen.getByRole('link', { name: 'เข้าสู่ระบบ' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'โหลดบัญชีอีกครั้ง' })).toBeNull();
  });

  it('uses exact account active state in the authenticated mobile menu', async () => {
    navigationMocks.pathname = '/dashboard/payments';
    navigationMocks.sessionResult.status = 'authenticated';
    navigationMocks.sessionResult.data = {
      user: { id: 'learner-1', name: 'Learner', email: 'learner@example.com', role: 'user' },
      expires: '2099-01-01T00:00:00.000Z',
    };
    const user = userEvent.setup();
    renderNavigation();

    await user.click(screen.getByRole('button', { name: 'เปิดเมนูหลัก' }));
    expect((await screen.findByRole('link', { name: 'การชำระเงิน' })).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'การเรียนของฉัน' }).hasAttribute('aria-current')).toBe(false);
    expect(screen.getByRole('link', { name: 'ใบรับรอง' }).hasAttribute('aria-current')).toBe(false);
    expect(screen.queryByRole('link', { name: 'ประกาศ' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'เมนูผู้ดูแล' })).toBeNull();
  });

  it('shows a desktop section cue for nested public routes', () => {
    navigationMocks.pathname = '/courses/typescript-foundations';
    renderNavigation();

    const coursesLink = screen.getAllByRole('link', { name: 'คอร์สทั้งหมด' })[0];
    expect(coursesLink.getAttribute('aria-current')).toBe('location');
  });

  it('renders guest actions without a loading skeleton when SSR initialSession is null', async () => {
    navigationMocks.sessionResult.status = 'loading';
    const user = userEvent.setup();
    renderNavigation(null);

    expect(screen.queryByLabelText('กำลังโหลดข้อมูลผู้ใช้')).toBeNull();
    expect(screen.getByRole('link', { name: 'เข้าสู่ระบบ' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'สมัครสมาชิก' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'เปิดเมนูหลัก' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText('กำลังโหลดเมนูบัญชี')).toBeNull();
    expect(within(dialog).getByRole('link', { name: 'เข้าสู่ระบบ' })).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: 'สมัครสมาชิก' })).toBeTruthy();
  });

  it('renders member actions without a loading skeleton when SSR initialSession has a user', () => {
    navigationMocks.sessionResult.status = 'loading';
    renderNavigation({
      user: { id: 'learner-1', name: 'Learner', email: 'learner@example.com', role: 'user' },
      expires: '2099-01-01T00:00:00.000Z',
    });

    expect(screen.queryByLabelText('กำลังโหลดข้อมูลผู้ใช้')).toBeNull();
    expect(screen.getByRole('link', { name: 'การเรียนของฉัน' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'เข้าสู่ระบบ' })).toBeNull();
  });

  it('keeps the desktop loading skeleton on static routes where initialSession is omitted', () => {
    navigationMocks.sessionResult.status = 'loading';
    renderNavigation(undefined);

    expect(screen.getByLabelText('กำลังโหลดข้อมูลผู้ใช้')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'เข้าสู่ระบบ' })).toBeNull();
  });
});
