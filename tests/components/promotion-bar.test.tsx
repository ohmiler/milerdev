// @vitest-environment jsdom

import { act, cleanup, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PromotionBar from '@/components/promotion/PromotionBar';
import PromotionCountdown from '@/components/promotion/PromotionCountdown';

// 31 Dec 2026 23:59 in Bangkok.
const END = '2026-12-31T16:59:00.000Z';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('promotion bar', () => {
  it('announces the offer, its end and the days left, and links to the courses', () => {
    render(<PromotionBar promotion={{ label: 'ลด 50% ทุกคอร์ส', maxDiscountPercent: 50, endsAt: END }} />);

    const bar = screen.getByRole('complementary', { name: 'โปรโมชั่น' });
    expect(bar.textContent).toContain('ลด 50% ทุกคอร์ส');
    expect(bar.textContent).toContain('ถึง 31 ธ.ค.');
    expect(bar.textContent).toContain('เหลือ 30 วัน');
    expect(screen.getByRole('link').getAttribute('href')).toBe('/sale');
  });

  it('keeps room for the countdown in the first paint, so the page below does not move when it appears', () => {
    const firstPaint = document.createElement('div');
    firstPaint.innerHTML = renderToString(<PromotionBar promotion={{ label: 'ลด 50% ทุกคอร์ส', maxDiscountPercent: 50, endsAt: END }} />);

    // The server does not know the visitor's clock, so it holds the place without naming a number of days.
    const room = firstPaint.querySelector('[aria-hidden="true"].invisible');
    expect(room?.textContent).toBe('เหลือ 00 วัน');
    expect(firstPaint.textContent).not.toContain('เหลือ 30 วัน');
  });

  it('hides itself once the promotion ends on the visitor clock, even on a cached page', () => {
    render(<PromotionBar promotion={{ label: 'ลด 50% ทุกคอร์ส', maxDiscountPercent: 50, endsAt: END }} />);
    expect(screen.queryByRole('complementary')).not.toBeNull();

    act(() => { vi.setSystemTime(new Date('2026-12-31T17:00:00.000Z')); vi.advanceTimersByTime(60 * 1000); });

    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('leaves out the end and countdown when the promotion has no end', () => {
    render(<PromotionBar promotion={{ label: 'คอร์สลดราคา สูงสุด 30%', maxDiscountPercent: 30, endsAt: null }} />);

    const bar = screen.getByRole('complementary', { name: 'โปรโมชั่น' });
    expect(bar.textContent).toContain('คอร์สลดราคา สูงสุด 30%');
    expect(bar.textContent).not.toContain('ถึง');
    expect(bar.textContent).not.toContain('เหลือ');
  });
});

describe('promotion countdown', () => {
  it('ticks every second on the last day and says when the promotion has ended', () => {
    vi.setSystemTime(new Date('2026-12-31T16:58:58.000Z'));
    render(<PromotionCountdown endsAt={END} precision="full" />);
    expect(screen.getByText('เหลือ 0 ชั่วโมง 0 นาที 2 วินาที')).toBeTruthy();

    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText('เหลือ 0 ชั่วโมง 0 นาที 1 วินาที')).toBeTruthy();

    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByText('หมดเวลาโปรแล้ว')).toBeTruthy();
  });
});
