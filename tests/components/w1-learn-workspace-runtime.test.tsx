// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: null }) }));
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock('@/components/course/LearningCurriculum', () => ({ default: () => <div data-testid="curriculum" /> }));
vi.mock('@/components/course/LearningNavbar', () => ({
  default: ({ onOpenSidebar }: { onOpenSidebar?: (el: HTMLElement | null) => void }) => (
    <button type="button" onClick={(event) => onOpenSidebar?.(event.currentTarget)}>
      open-mobile-curriculum
    </button>
  ),
}));
vi.mock('@/components/ui/Toast', () => ({ showToast: vi.fn() }));
vi.mock('@/components/video/BunnyPlayer', () => ({
  default: () => (
    <iframe
      title="วิดีโอบทเรียน ทดลอง"
      src="https://iframe.mediadelivery.net/embed/123/video-runtime"
    />
  ),
}));

import LearnPageClient from '@/components/course/LearnPageClient';

const longThaiPrevTitle = 'บทเรียนก่อนหน้าที่ชื่อยาวมากๆเพื่อตรวจสอบการตัดคำและป้องกันการล้นจอโทรศัพท์ขนาดสามร้อยยี่สิบพิกเซล';
const longThaiNextTitle = 'บทเรียนถัดไปที่ชื่อยาวมากๆเพื่อตรวจสอบการตัดคำและป้องกันการล้นจอโทรศัพท์ขนาดสามร้อยเก้าสิบพิกเซล';

const prevLocked = {
  id: 'lesson-prev',
  title: longThaiPrevTitle,
  videoDuration: 240,
  isFreePreview: false,
  sectionId: 'sec-1',
  sectionTitle: 'พื้นฐาน',
};

const currentPreview = {
  id: 'lesson-current',
  title: 'บทเรียนทดลองกลางคอร์ส',
  videoDuration: 300,
  isFreePreview: true,
  sectionId: 'sec-1',
  sectionTitle: 'พื้นฐาน',
};

const nextLocked = {
  id: 'lesson-next',
  title: longThaiNextTitle,
  videoDuration: 360,
  isFreePreview: false,
  sectionId: 'sec-1',
  sectionTitle: 'พื้นฐาน',
};

function renderGuestPreviewWorkspace() {
  return render(
    <LearnPageClient
      course={{ id: 'course-1', slug: 'nextjs-production', title: 'Next.js Production' }}
      currentLesson={{
        ...currentPreview,
        content: null,
        videoUrl: 'https://iframe.mediadelivery.net/embed/123/video-runtime',
      }}
      allLessons={[prevLocked, currentPreview, nextLocked]}
      prevLesson={prevLocked}
      nextLesson={nextLocked}
      currentIndex={1}
      isEnrolled={false}
      canTrackProgress={false}
      completedLessonIds={[]}
      currentProgress={{ completed: false, watchTimeSeconds: 0 }}
    />,
  );
}

describe('W1.3 learning workspace runtime behavior', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('uses pointer-events-none instead of hiding the iframe when opening the mobile curriculum drawer', () => {
    const { container } = renderGuestPreviewWorkspace();
    const videoFrame = container.querySelector('[data-learning-video-frame]')!;

    expect(videoFrame.className).not.toContain('pointer-events-none');
    expect(videoFrame.className).not.toContain('invisible');
    expect(videoFrame.className).not.toContain('[&_iframe]:hidden');

    fireEvent.click(screen.getByRole('button', { name: 'open-mobile-curriculum' }));

    expect(videoFrame.className).toContain('pointer-events-none');
    expect(videoFrame.className).not.toContain('invisible');
    expect(videoFrame.className).not.toContain('[&_iframe]:hidden');
    expect(screen.getByTitle('วิดีโอบทเรียน ทดลอง')).toBeTruthy();
  });

  it('uses pointer-events-none without hiding playback when opening and closing the locked-lesson dialog', () => {
    const { container } = renderGuestPreviewWorkspace();
    const videoFrame = container.querySelector('[data-learning-video-frame]')!;

    const lockedPrevButton = screen.getByRole('button', { name: new RegExp(longThaiPrevTitle) });
    fireEvent.click(lockedPrevButton);

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(videoFrame.className).toContain('pointer-events-none');
    expect(videoFrame.className).not.toContain('invisible');
    expect(videoFrame.className).not.toContain('[&_iframe]:hidden');

    fireEvent.click(screen.getByRole('button', { name: 'ไว้ก่อน' }));
    expect(videoFrame.className).not.toContain('pointer-events-none');
  });

  it('contains long Thai titles in the locked prevLesson button with min-w-0 and truncate parity', () => {
    renderGuestPreviewWorkspace();

    const lockedPrevButton = screen.getByRole('button', { name: new RegExp(longThaiPrevTitle) });
    expect(lockedPrevButton.className).toContain('min-w-0');
    expect(lockedPrevButton.className).toContain('max-w-full');

    const titleEl = lockedPrevButton.querySelector('strong');
    expect(titleEl?.textContent).toBe(longThaiPrevTitle);
    expect(titleEl?.className).toContain('truncate');
    expect(titleEl?.parentElement?.className).toContain('min-w-0');
    expect(lockedPrevButton.querySelector('small')?.textContent).toBe('บทก่อนหน้า');
  });
});
