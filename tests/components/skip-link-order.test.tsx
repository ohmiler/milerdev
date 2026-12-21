// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
  signOut: vi.fn(),
}));

import EmptyCourseWorkspace from '@/app/courses/[slug]/learn/EmptyCourseWorkspace';
import Navbar from '@/components/layout/Navbar';

describe('Skip-link focus order and top-level landmarks (FE-018)', () => {
  afterEach(cleanup);

  it('places SkipToMainContent strictly before an active PromotionBar and avoids duplicate skip links', () => {
    render(
      <Navbar
        promotion={{
          label: 'ลดสูงสุด 50%',
          maxDiscountPercent: 50,
          endsAt: '2099-12-31T16:59:00.000Z',
        }}
      />,
    );

    const skipLinks = screen.getAllByRole('link', { name: 'ข้ามไปเนื้อหาหลัก' });
    expect(skipLinks).toHaveLength(1);
    expect(skipLinks[0].getAttribute('href')).toBe('#main-content');

    const promoBar = screen.getByRole('complementary', { name: 'โปรโมชั่น' });
    expect(skipLinks[0].compareDocumentPosition(promoBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const firstLinkInDom = document.querySelector('a');
    expect(firstLinkInDom).toBe(skipLinks[0]);
  });

  it('gives EmptyCourseWorkspace a SkipToMainContent link and keeps <header> as a top-level sibling above <main>', () => {
    const { container } = render(
      <EmptyCourseWorkspace
        courseTitle="TypeScript Production"
        courseSlug="typescript-production"
        paymentSuccess
      />,
    );

    const skipLink = screen.getByRole('link', { name: 'ข้ามไปเนื้อหาหลัก' });
    const header = container.querySelector('header');
    const main = screen.getByRole('main');

    expect(skipLink.getAttribute('href')).toBe('#main-content');
    expect(main.id).toBe('main-content');
    expect(header).not.toBeNull();
    expect(main.contains(header)).toBe(false);
    expect(skipLink.compareDocumentPosition(header!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(header!.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
