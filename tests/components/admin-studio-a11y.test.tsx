// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navMock = vi.hoisted(() => ({
  pathname: '/admin/lessons/lesson-1/present',
  push: vi.fn(),
  refresh: vi.fn(),
}));

const authMock = vi.hoisted(() => ({
  requireAdminPage: vi.fn(async () => ({
    id: 'admin-1',
    name: 'Miler Admin',
    email: 'admin@milerdev.test',
    role: 'admin',
  })),
}));

const toastMock = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => navMock.pathname,
  useRouter: () => ({ push: navMock.push, refresh: navMock.refresh }),
}));
vi.mock('@/lib/auth/admin-page', () => ({ requireAdminPage: authMock.requireAdminPage }));
vi.mock('@/components/ui/Toast', () => ({ showToast: toastMock.showToast }));

import AdminLayout from '@/app/admin/layout';
import LessonPresenterStudio from '@/components/admin/LessonPresenterStudio';
import LessonSlideDeck from '@/components/admin/LessonSlideDeck';
import RichTextEditor from '@/components/admin/RichTextEditor';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const sampleTeachingGuidePayload = {
  lesson: {
    id: 'lesson-1',
    title: 'บทเรียนทดสอบ Studio',
    courseId: 'course-1',
  },
  navigation: {
    position: 1,
    total: 3,
    prevLesson: null,
    nextLesson: { id: 'lesson-2', title: 'บทถัดไป' },
  },
  guide: {
    version: 1,
    lessonId: 'lesson-1',
    productionStatus: 'scripted',
    targetDurationMinutes: 8,
    gitBranch: 'feat/demo',
    hook: 'เปิดคลิปด้วยการแก้ปัญหาจริง',
    scriptSteps: [
      {
        id: 'step-1',
        title: 'ขั้นตอนที่ 1: เตรียมโปรเจกต์',
        slidePoints: '- ติดตั้งแพ็กเกจ\n- ตั้งค่าไฟล์หลัก',
        talkingPoints: '- อธิบายภาพรวมก่อนลงมือทำ',
        screenCue: 'เปิดหน้าจอ Terminal',
        command: 'npm run dev',
        codeSnippet: 'console.log("hello");',
        codeLanguage: 'typescript',
      },
    ],
    preRecordChecklist: ['ปิดแจ้งเตือน'],
    recordingMarkers: [],
  },
};

describe('Admin Studio landmarks, keyboard shortcuts, and RichTextEditor exit guidance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navMock.pathname = '/admin/lessons/lesson-1/present';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(sampleTeachingGuidePayload)),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('omits AdminSidebar, AdminHeader, and outer <main> on fullscreen studio routes while keeping them on edit routes', async () => {
    navMock.pathname = '/admin/lessons/lesson-1/present';
    const presentTree = await AdminLayout({
      children: <LessonPresenterStudio lessonId="lesson-1" />,
    });
    const { container: presentContainer, unmount: unmountPresent } = render(presentTree);

    await screen.findByRole('heading', { level: 1, name: 'บทเรียนทดสอบ Studio' });

    expect(presentContainer.querySelectorAll('main')).toHaveLength(1);
    expect(presentContainer.querySelector('main main')).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'แถบนำทางผู้ดูแลระบบ' })).toBeNull();
    expect(screen.getByRole('link', { name: 'ข้ามไปเนื้อหาหลัก' }).getAttribute('href')).toBe('#main-content');
    expect(presentContainer.querySelector('main')?.id).toBe('main-content');
    unmountPresent();

    navMock.pathname = '/admin/lessons/lesson-1/slides';
    const slidesTree = await AdminLayout({
      children: <LessonSlideDeck lessonId="lesson-1" />,
    });
    const { container: slidesContainer, unmount: unmountSlides } = render(slidesTree);

    await screen.findByRole('heading', { level: 1, name: 'บทเรียนทดสอบ Studio' });
    expect(slidesContainer.querySelectorAll('main')).toHaveLength(1);
    expect(slidesContainer.querySelector('main main')).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'แถบนำทางผู้ดูแลระบบ' })).toBeNull();
    unmountSlides();

    navMock.pathname = '/admin/lessons/lesson-1/edit';
    const editTree = await AdminLayout({ children: <h1>แก้ไขบทเรียน</h1> });
    render(editTree);
    expect(screen.getByRole('complementary', { name: 'แถบนำทางผู้ดูแลระบบ' })).toBeTruthy();
    expect(screen.getByRole('main').id).toBe('main-content');
  });

  it('preserves browser modifier shortcuts, protects button Space, allows disabling single-key shortcuts, and enables mobile scrolling in LessonPresenterStudio', async () => {
    const { container } = render(<LessonPresenterStudio lessonId="lesson-1" />);
    await screen.findByRole('heading', { level: 1, name: 'บทเรียนทดสอบ Studio' });

    const studioRoot = container.firstElementChild as HTMLElement;
    expect(studioRoot.className).toContain('overflow-y-auto');
    expect(studioRoot.className).toContain('md:overflow-hidden');

    // Ctrl+R / Meta+R / Ctrl+H / Ctrl+X must never be intercepted.
    for (const init of [
      { key: 'r', ctrlKey: true },
      { key: 'r', metaKey: true },
      { key: 'h', ctrlKey: true },
      { key: 'x', ctrlKey: true },
      { key: 'j', ctrlKey: true },
    ]) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(toastMock.showToast).not.toHaveBeenCalled();

    // Space on a focused button should not hijack native button activation.
    const exitLink = screen.getByRole('link', { name: /ออก/ });
    exitLink.focus();
    const spaceOnLink = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    exitLink.dispatchEvent(spaceOnLink);
    expect(spaceOnLink.defaultPrevented).toBe(false);

    // Turning off single-character shortcuts prevents 'r' and 'j' while keeping ArrowRight active.
    const toggleBtn = screen.getByRole('button', { name: 'ปิดคีย์ลัดแป้นพิมพ์ตัวอักษรเดียว' });
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');

    const rEvent = new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true });
    window.dispatchEvent(rEvent);
    expect(rEvent.defaultPrevented).toBe(false);
    expect(toastMock.showToast).not.toHaveBeenCalled();

    const jEvent = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true });
    window.dispatchEvent(jEvent);
    expect(jEvent.defaultPrevented).toBe(false);
    expect(screen.getByText('ขั้นที่ 1 / 2')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(screen.getByText('ขั้นที่ 2 / 2')).toBeTruthy();
    });
  });

  it('preserves Ctrl/Cmd+F, Ctrl+P, Ctrl+T, Ctrl+H, allows disabling single-key shortcuts, and keeps an h1 on step slides in LessonSlideDeck', async () => {
    render(<LessonSlideDeck lessonId="lesson-1" />);
    await screen.findByRole('heading', { level: 1, name: 'บทเรียนทดสอบ Studio' });

    for (const init of [
      { key: 'f', ctrlKey: true },
      { key: 'f', metaKey: true },
      { key: 'p', ctrlKey: true },
      { key: 't', ctrlKey: true },
      { key: 'h', ctrlKey: true },
    ]) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }

    // Disable single-character shortcuts; pressing 'h' should not hide the bottom HUD.
    const toggleBtn = screen.getByRole('button', { name: 'ปิดคีย์ลัดแป้นพิมพ์ตัวอักษรเดียว' });
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');

    const hEvent = new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true });
    window.dispatchEvent(hEvent);
    expect(hEvent.defaultPrevented).toBe(false);
    expect(screen.getByRole('button', { name: 'ซ่อนแถบควบคุม (กด H เพื่อแสดง)' })).toBeTruthy();

    // ArrowRight still advances to step slide and preserves h1 -> h2 hierarchy.
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'ขั้นตอนที่ 1: เตรียมโปรเจกต์' })).toBeTruthy();
    });
    expect(screen.getByRole('heading', { level: 1, name: 'บทเรียนทดสอบ Studio' })).toBeTruthy();
  });

  it('documents RichTextEditor Tab/Shift+Tab/Esc code-block keyboard instructions via aria-describedby and blocks H1 headings', async () => {
    const onChange = vi.fn();
    render(
      <>
        <span id="lesson-body-label">เนื้อหาบทเรียน</span>
        <RichTextEditor
          labelledBy="lesson-body-label"
          content="<h1>หัวข้อใหญ่</h1><h2>หัวข้อย่อย</h2><p>ข้อความ</p>"
          onChange={onChange}
        />
      </>,
    );

    const textbox = await screen.findByRole('textbox', { name: 'เนื้อหาบทเรียน' });
    const describedById = textbox.getAttribute('aria-describedby');
    expect(describedById).toBeTruthy();

    const hintEl = document.getElementById(describedById!);
    expect(hintEl?.textContent).toContain('Tab');
    expect(hintEl?.textContent).toContain('Esc');

    // StarterKit heading levels are restricted to [2, 3], so pasted/loaded <h1> is not rendered as <h1> inside editor.
    expect(textbox.querySelector('h1')).toBeNull();
    expect(textbox.querySelector('h2')?.textContent).toBe('หัวข้อย่อย');
  });
});
