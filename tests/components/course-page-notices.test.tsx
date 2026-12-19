// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import CoursePageNotices from '@/components/course/CoursePageNotices';

afterEach(() => {
  cleanup();
});

let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

vi.mock('@/components/checkout/PaymentCancellationNotice', () => ({
  default: () => <div data-testid="payment-cancelled-notice">cancelled</div>,
}));

vi.mock('@/components/course/CourseAccessDeniedNotice', () => ({
  default: () => <div data-testid="access-denied-notice">denied</div>,
}));

describe('CoursePageNotices', () => {
  it('renders nothing when no notice query parameters are present', () => {
    mockSearchParams = new URLSearchParams();
    const { container } = render(<CoursePageNotices />);
    expect(container.firstChild).toBeNull();
  });

  it('renders payment cancellation notice when payment=cancelled', () => {
    mockSearchParams = new URLSearchParams('payment=cancelled');
    render(<CoursePageNotices />);
    expect(screen.getByTestId('payment-cancelled-notice')).toBeTruthy();
    expect(screen.queryByTestId('access-denied-notice')).toBeNull();
  });

  it('renders access denied notice when access=denied', () => {
    mockSearchParams = new URLSearchParams('access=denied');
    render(<CoursePageNotices />);
    expect(screen.getByTestId('access-denied-notice')).toBeTruthy();
    expect(screen.queryByTestId('payment-cancelled-notice')).toBeNull();
  });

  it('keeps /courses/[slug] configured for on-demand ISR without server searchParams', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/app/courses/[slug]/page.tsx'), 'utf8');
    expect(source).toContain('export const revalidate = 21600;');
    expect(source).toContain('export async function generateStaticParams()');
    expect(source).not.toMatch(/\bsearchParams\b/);
    expect(source).toContain('<CoursePageNotices />');
  });
});
