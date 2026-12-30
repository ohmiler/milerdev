// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }));

import ContactForm from '@/components/contact/ContactForm';
import { CONTACT_EMAIL } from '@/lib/content/contact';

const MESSAGE = 'โอนเงินแล้วแต่ยังเข้าเรียนไม่ได้ครับ';
const fetchMock = vi.fn<typeof fetch>();

function answer(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
}

function sendMessage() {
  render(<ContactForm />);
  fireEvent.change(screen.getByLabelText('ชื่อ'), { target: { value: 'สมชาย' } });
  fireEvent.change(screen.getByLabelText('อีเมล'), { target: { value: 'somchai@example.test' } });
  fireEvent.click(screen.getByRole('radio', { name: 'การชำระเงิน' }));
  fireEvent.change(screen.getByLabelText('รายละเอียด'), { target: { value: MESSAGE } });
  fireEvent.click(screen.getByRole('button', { name: 'ส่งข้อความถึงทีม' }));
}

describe('Contact form result', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps the message, says it failed, and offers email when the site cannot send', async () => {
    answer(503, { error: 'ระบบส่งข้อความไม่ได้ในขณะนี้' });
    sendMessage();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('ส่งข้อความไม่สำเร็จ');
    expect(alert.textContent).toContain('ระบบส่งข้อความไม่ได้ในขณะนี้');
    expect(screen.getByRole('link', { name: `ส่งอีเมลไปที่ ${CONTACT_EMAIL}` }).getAttribute('href')).toBe(`mailto:${CONTACT_EMAIL}`);
    expect((screen.getByLabelText('รายละเอียด') as HTMLTextAreaElement).value).toBe(MESSAGE);
    // The body contains the alert too, so it must not be what has the focus.
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.contains(alert)).toBe(true);
  });

  it('moves to the answer when the message was sent, and clears what was written', async () => {
    answer(200, { success: true });
    sendMessage();

    const status = (await screen.findByText('ส่งข้อความเรียบร้อย')).closest('[role="status"]');
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.contains(status)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'ส่งข้อความใหม่' }));
    expect((screen.getByLabelText('รายละเอียด') as HTMLTextAreaElement).value).toBe('');
  });

  it('does not send people to email for something they can fix in the form', async () => {
    answer(400, { error: 'อีเมลไม่ถูกต้อง' });
    sendMessage();

    expect((await screen.findByRole('alert')).textContent).toContain('อีเมลไม่ถูกต้อง');
    expect(screen.queryByRole('link', { name: `ส่งอีเมลไปที่ ${CONTACT_EMAIL}` })).toBeNull();
  });
});
