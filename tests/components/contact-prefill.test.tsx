// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sessionState = vi.hoisted(() => ({
  data: null as { user: { name?: string | null; email?: string | null } } | null,
  status: 'unauthenticated' as 'authenticated' | 'unauthenticated',
}));

vi.mock('@/lib/auth-client', () => ({
  useSession: () => sessionState,
}));

vi.mock('@/lib/courses/site-promotion', () => ({
  getSitePromotion: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/navbar-session', () => ({
  readNavbarSession: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/security/turnstile', () => ({
  getPublicTurnstileSiteKey: vi.fn().mockReturnValue(null),
}));

vi.mock('@/components/layout/Navbar', () => ({ default: () => <div data-testid="navbar" /> }));
vi.mock('@/components/layout/Footer', () => ({ default: () => <div data-testid="footer" /> }));

import ContactPage from '@/app/contact/page';
import ContactForm from '@/components/contact/ContactForm';

describe('Contact page query prefill (FE-005)', () => {
  beforeEach(() => {
    sessionState.data = null;
    sessionState.status = 'unauthenticated';
  });

  afterEach(() => {
    cleanup();
  });

  it('pre-selects a valid payment topic and seeds the sanitized payment reference from URL searchParams', async () => {
    const page = await ContactPage({
      searchParams: Promise.resolve({ subject: 'การชำระเงิน', ref: 'pay_audit_123' }),
    });
    render(page);

    const paymentRadio = screen.getByRole('radio', { name: 'การชำระเงิน' }) as HTMLInputElement;
    expect(paymentRadio.checked).toBe(true);

    const messageBox = screen.getByLabelText('รายละเอียด') as HTMLTextAreaElement;
    expect(messageBox.value).toBe('เลขอ้างอิงการชำระเงิน: pay_audit_123\n');
  });

  it('ignores unknown subjects and unsafe ref values safely', async () => {
    const page = await ContactPage({
      searchParams: Promise.resolve({
        subject: 'หัวข้อปลอม',
        ref: '<script>alert(1)</script>',
      }),
    });
    render(page);

    for (const radio of screen.getAllByRole('radio') as HTMLInputElement[]) {
      expect(radio.checked).toBe(false);
    }
    const messageBox = screen.getByLabelText('รายละเอียด') as HTMLTextAreaElement;
    expect(messageBox.value).toBe('');
  });

  it('preserves prefilled subject and payment reference when a signed-in member auto-fills name and email', () => {
    sessionState.data = { user: { name: 'สมชาย ใจดี', email: 'somchai@example.com' } };
    sessionState.status = 'authenticated';

    render(<ContactForm initialSubject="การชำระเงิน" initialReference="pay-uuid-99" />);

    expect((screen.getByLabelText('ชื่อ') as HTMLInputElement).value).toBe('สมชาย ใจดี');
    expect((screen.getByLabelText('อีเมล') as HTMLInputElement).value).toBe('somchai@example.com');
    expect((screen.getByRole('radio', { name: 'การชำระเงิน' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('รายละเอียด') as HTMLTextAreaElement).value).toBe('เลขอ้างอิงการชำระเงิน: pay-uuid-99\n');
  });
});
