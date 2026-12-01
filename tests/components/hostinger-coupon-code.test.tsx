// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CouponCode from '@/components/sponsor/CouponCode';

afterEach(() => { cleanup(); Reflect.deleteProperty(navigator, 'clipboard'); });

describe('Hostinger coupon code', () => {
  it('copies the code and says so', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<CouponCode />);

    await user.click(screen.getByRole('button', { name: 'คัดลอกโค้ด' }));

    expect(writeText).toHaveBeenCalledWith('MILERDEV');
    expect(screen.getByRole('button', { name: 'คัดลอกแล้ว' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('คัดลอกโค้ด MILERDEV แล้ว');
  });

  it('tells the visitor to type the code when the browser will not copy it', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<CouponCode />);

    await user.click(screen.getByRole('button', { name: 'คัดลอกโค้ด' }));

    expect(screen.getByRole('status').textContent).toBe('คัดลอกไม่ได้ พิมพ์ MILERDEV ในช่องคูปองเองได้เลย');
    expect(screen.getByRole('button', { name: 'คัดลอกโค้ด' })).toBeTruthy();
  });
});
