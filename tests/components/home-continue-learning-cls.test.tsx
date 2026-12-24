// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sessionState = vi.hoisted(() => ({
  data: null as { user: { id: string; name?: string; email?: string; role?: string } } | null,
  status: 'unauthenticated' as 'authenticated' | 'unauthenticated',
}));

vi.mock('@/lib/auth-client', () => ({
  useSession: () => sessionState,
}));

import HomeContinueLearningSlot, { HomeContinueLearningProvider } from '@/components/home/HomeContinueLearningSlot';
import HomeHeroActions from '@/components/home/HomeHeroActions';
import MobileNavigationPanel from '@/components/layout/MobileNavigationPanel';

const activeLearning = {
  course: { title: 'HTML & CSS', slug: 'html-css', thumbnailUrl: null },
  lesson: { title: 'Flexbox', position: 4 },
  progress: { completedLessons: 3, totalLessons: 12, percent: 25 },
  continuation: 'resume' as const,
  href: '/courses/html-css/learn',
};

describe('Returning-learner Home CTA hierarchy and non-shifting drawer placement (FE-012)', () => {
  beforeEach(() => {
    sessionState.data = null;
    sessionState.status = 'unauthenticated';
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('demotes the Home hero catalog CTA to heroOutline when ContinueLearningBar activates so only one primary blue CTA appears', async () => {
    sessionState.data = { user: { id: 'learner-1', name: 'Miler' } };
    sessionState.status = 'authenticated';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ learning: activeLearning }),
    }));

    render(
      <HomeContinueLearningProvider>
        <HomeHeroActions forVisitor freeLessonHref="/courses/html-css/learn/l1" />
        <HomeContinueLearningSlot />
      </HomeContinueLearningProvider>,
    );

    const resumeLink = await screen.findByRole('link', { name: 'เรียนต่อ' });
    expect(resumeLink.getAttribute('data-variant')).toBe('default');

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' }).getAttribute('data-variant')).toBe('heroOutline');
    });
  });

  it('keeps the Home hero catalog CTA primary when a signed-in member has no active course to resume', async () => {
    sessionState.data = { user: { id: 'learner-2', name: 'New Member' } };
    sessionState.status = 'authenticated';
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ learning: null }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <HomeContinueLearningProvider>
        <HomeHeroActions forVisitor freeLessonHref="/courses/html-css/learn/l1" />
        <HomeContinueLearningSlot />
      </HomeContinueLearningProvider>,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('link', { name: 'เรียนต่อ' })).toBeNull();
    expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' }).getAttribute('data-variant')).toBe('hero');
  });

  it('renders MobileContinueCard after account and primary navigation lists so drawer links never shift mid-tap', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ learning: activeLearning }),
    }));

    render(
      <MobileNavigationPanel
        session={{ user: { id: 'learner-1', name: 'Miler', email: 'miler@example.test', role: 'student' }, expires: '2099-01-01' }}
        sessionStatus="authenticated"
        isAdmin={false}
        pathname="/"
        onClose={vi.fn()}
        onReloadAccount={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    const continueSection = await screen.findByRole('region', { name: 'เรียนต่อจากครั้งก่อน' });
    const accountNav = screen.getByRole('navigation', { name: 'เมนูบัญชีสมาชิก' });
    const primaryNav = screen.getByRole('navigation', { name: 'ลิงก์หลัก' });

    expect(accountNav.compareDocumentPosition(continueSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(primaryNav.compareDocumentPosition(continueSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
