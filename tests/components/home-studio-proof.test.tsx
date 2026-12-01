// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import StudioProofSection from '@/components/home/StudioProofSection';

describe('Home instructor section', () => {
  afterEach(cleanup);

  it('introduces the instructor with numbers a visitor can check, and the rating when there is one', () => {
    render(<StudioProofSection rating={{ averageRating: 5, reviewCount: 13 }} />);
    const section = screen.getByRole('region', { name: /จารย์โอม สอนทั้งบนเวที/ });

    expect(within(section).getByText(/ปฏิภาณ เพ็งเภา ผู้ก่อตั้ง MilerDev/)).toBeTruthy();
    // Rounded down from 196K subscribers and 3.7K videos (2026-10-07) so it stays true.
    expect(within(section).getByText('190,000+')).toBeTruthy();
    expect(within(section).getByText('3,700+')).toBeTruthy();
    expect(within(section).getByText(/กว่า 3,700 คลิป/)).toBeTruthy();
    expect(within(section).getByText('5.0')).toBeTruthy();
    expect(within(section).getByText('จาก 13 รีวิวที่ยืนยันแล้ว')).toBeTruthy();
  });

  it('leaves the rating out when there are no verified reviews', () => {
    render(<StudioProofSection rating={null} />);

    expect(screen.queryByText(/รีวิวที่ยืนยันแล้ว/)).toBeNull();
  });

  it('links to the channel in a new tab without leaking the opener, and to the About page', () => {
    render(<StudioProofSection />);

    const channel = screen.getByRole('link', { name: 'ช่อง YouTube' });
    expect(channel.getAttribute('href')).toBe('https://www.youtube.com/@MilerDev');
    expect(channel.getAttribute('target')).toBe('_blank');
    expect(channel.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('link', { name: 'รู้จัก MilerDev' }).getAttribute('href')).toBe('/about');
  });

  it('shows three described photos and no caption under them', () => {
    render(<StudioProofSection />);
    const section = screen.getByRole('region', { name: /จารย์โอม สอนทั้งบนเวที/ });

    const photos = within(section).getAllByRole('img');
    expect(photos).toHaveLength(3);
    for (const photo of photos) expect(photo.getAttribute('alt')).not.toBe('');
    expect(section.querySelector('figcaption')).toBeNull();
    expect(within(section).queryAllByRole('button')).toHaveLength(0);
  });
});
