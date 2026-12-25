// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import CourseCoverImage from '@/components/course/CourseCoverImage';

afterEach(cleanup);

const coverAt = (src: string) => (
  <CourseCoverImage cover={{ src, optimized: false }} fallback={<p>artwork</p>} alt="React course" width={640} height={360} />
);

describe('CourseCoverImage', () => {
  it('shows the cover and keeps the fallback out of the page while it loads', () => {
    render(coverAt('https://images.example.test/react.png'));

    expect(screen.getByAltText('React course')).toBeTruthy();
    expect(screen.queryByText('artwork')).toBeNull();
  });

  it('replaces a cover that cannot be loaded with the fallback', () => {
    render(coverAt('https://images.example.test/gone.png'));

    fireEvent.error(screen.getByAltText('React course'));

    expect(screen.queryByAltText('React course')).toBeNull();
    expect(screen.getByText('artwork')).toBeTruthy();
  });

  it('tries again when the course gets a different cover', () => {
    const { rerender } = render(coverAt('https://images.example.test/gone.png'));
    fireEvent.error(screen.getByAltText('React course'));

    rerender(coverAt('https://images.example.test/new.png'));

    expect(screen.getByAltText('React course').getAttribute('src')).toBe('https://images.example.test/new.png');
    expect(screen.queryByText('artwork')).toBeNull();
  });

  it('shows the fallback at once when the course has no cover', () => {
    render(<CourseCoverImage cover={null} fallback={<p>artwork</p>} alt="React course" width={640} height={360} />);

    expect(screen.getByText('artwork')).toBeTruthy();
    expect(screen.queryByAltText('React course')).toBeNull();
  });
});
