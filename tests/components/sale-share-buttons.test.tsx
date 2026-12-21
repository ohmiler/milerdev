// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ShareButtons from '@/components/sale/ShareButtons';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('sale share buttons', () => {
  it('opens each network\'s share screen in a new tab without access to this page', () => {
    render(<ShareButtons url="https://milerdev.com/sale" text="โปรธันวาคม" />);

    for (const [name, origin] of [['Facebook', 'https://www.facebook.com'], ['LINE', 'https://social-plugins.line.me'], ['X', 'https://twitter.com']]) {
      const link = screen.getByRole('link', { name: `${name} (เปิดในแท็บใหม่)` });
      expect(link.getAttribute('href')?.startsWith(origin)).toBe(true);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(screen.getByText('milerdev.com/sale')).toBeTruthy();
  });

  it('copies the page address and says so', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<ShareButtons url="https://milerdev.com/sale" text="โปรธันวาคม" />);

    await user.click(screen.getByRole('button', { name: 'คัดลอกลิงก์' }));

    expect(writeText).toHaveBeenCalledWith('https://milerdev.com/sale');
    expect(screen.getByRole('status').textContent).toBe('คัดลอกลิงก์แล้ว');
  });

  it('offers the phone\'s own share menu only where the browser has one', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    render(<ShareButtons url="https://milerdev.com/sale" text="โปรธันวาคม" />);

    await userEvent.setup().click(await screen.findByRole('button', { name: 'แชร์' }));
    expect(share).toHaveBeenCalledWith({ url: 'https://milerdev.com/sale', text: 'โปรธันวาคม' });
    Reflect.deleteProperty(navigator, 'share');
  });
});
