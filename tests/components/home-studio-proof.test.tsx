// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import StudioProofSection from '@/components/home/StudioProofSection';

describe('Home instructor section', () => {
  afterEach(cleanup);

  it('introduces the instructor by name, with the number of videos a visitor can check', () => {
    render(<StudioProofSection />);
    const section = screen.getByRole('region', { name: /จารย์โอม สอนทั้งบนเวที/ });

    expect(within(section).getByText(/ปฏิภาณ เพ็งเภา ผู้ก่อตั้ง MilerDev/)).toBeTruthy();
    // Rounded down from 3,875 videos (2026-12-26) so it stays true.
    expect(within(section).getByText(/กว่า 3,800 คลิป/)).toBeTruthy();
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
