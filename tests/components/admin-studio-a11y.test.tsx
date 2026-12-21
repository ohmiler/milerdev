// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => ({
  requireAdminPage: vi.fn(async () => ({
    id: 'admin-1',
    name: 'Miler Admin',
    email: 'admin@milerdev.test',
    role: 'admin',
  })),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/lessons/lesson-1/edit',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/lib/auth/admin-page', () => ({ requireAdminPage: authMock.requireAdminPage }));

import AdminLayout from '@/app/admin/layout';
import RichTextEditor from '@/components/admin/RichTextEditor';

describe('Admin layout landmarks and RichTextEditor exit guidance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders AdminSidebar, skip link, and a single main landmark on admin edit routes', async () => {
    const editTree = await AdminLayout({ children: <h1>แก้ไขบทเรียน</h1> });
    const { container } = render(editTree);

    expect(container.querySelectorAll('main')).toHaveLength(1);
    expect(screen.getByRole('complementary', { name: 'แถบนำทางผู้ดูแลระบบ' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ข้ามไปเนื้อหาหลัก' }).getAttribute('href')).toBe('#main-content');
    expect(screen.getByRole('main').id).toBe('main-content');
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
