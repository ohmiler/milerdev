// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const navMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  params: { id: 'course-1', lessonId: 'lesson-1' } as Record<string, string>,
}));
const toastMock = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: navMock.push,
    replace: navMock.replace,
    refresh: navMock.refresh,
  }),
  useParams: () => navMock.params,
  usePathname: () => '/admin/courses/course-1/edit',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; unoptimized?: boolean }) => {
    const { fill, unoptimized, alt = '', ...imageProps } = props;
    void fill;
    void unoptimized;
    return <img {...imageProps} alt={alt} />;
  },
}));
vi.mock('@/components/ui/Toast', () => ({ showToast: toastMock.showToast }));

import EditCoursePage from '@/app/admin/courses/[id]/edit/page';
import ManageLessonsPage from '@/app/admin/courses/[id]/lessons/page';
import EditLessonPage from '@/app/admin/lessons/[lessonId]/edit/page';
import DraggableLessonList, { type Lesson } from '@/components/admin/DraggableLessonList';
import ImageUpload, { MAX_IMAGE_UPLOAD_BYTES, validateImageUploadFile } from '@/components/admin/ImageUpload';
import RichTextEditor, { validateEditorLinkUrl } from '@/components/admin/RichTextEditor';
import TagSelector from '@/components/admin/TagSelector';
import { evaluatePromoPricing } from '@/lib/admin/status-presentation';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function dispatchBeforeUnload() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

const emptyRectList = () => ({
  length: 0,
  item: () => null,
  [Symbol.iterator]: function* () {},
}) as unknown as DOMRectList;

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn();
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.getClientRects = emptyRectList;
  if (typeof Range !== 'undefined') {
    Range.prototype.getClientRects = emptyRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  }
});

beforeEach(() => {
  vi.clearAllMocks();
  navMock.params = { id: 'course-1', lessonId: 'lesson-1' };
  vi.stubGlobal(
    'ResizeObserver',
    class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('W2.4b Course Edit dirty state, safer save, publish warning, and promo validation', () => {
  const sampleCourseResponse = {
    course: {
      id: 'course-1',
      title: 'React สำหรับงานจริง',
      slug: 'react-production',
      description: '<p>คำอธิบายคอร์ส</p>',
      price: '1000',
      status: 'draft',
      thumbnailUrl: '',
      previewVideoUrl: '',
      promoPrice: null,
      promoStartsAt: null,
      promoEndsAt: null,
      instructorId: null,
      summary: 'สรุปคอร์ส',
      learningOutcomes: [],
      targetAudience: [],
      prerequisites: [],
      prerequisiteCourseId: null,
    },
    instructorOptions: [],
    prerequisiteOptions: [],
    tags: [],
  };

  function mockCourseApi(onPut?: () => Response) {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/admin/tags') {
        return jsonResponse({ tags: [] });
      }
      if (url === '/api/admin/courses/course-1' && init?.method === 'PUT') {
        return onPut ? onPut() : jsonResponse({ message: 'อัพเดทคอร์สสำเร็จ' });
      }
      if (url === '/api/admin/courses/course-1') {
        return jsonResponse(sampleCourseResponse);
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('evaluates promo pricing so discounts are never negative', () => {
    expect(evaluatePromoPricing('1000', '1200')).toEqual({
      hasPromoInput: true,
      hasValidPromo: false,
      discountPercent: 0,
      error: 'ราคาโปรโมชั่นต้องน้อยกว่าราคาหลัก',
    });
    expect(evaluatePromoPricing('1000', '1000').hasValidPromo).toBe(false);
    expect(evaluatePromoPricing('0', '500').hasValidPromo).toBe(false);
    expect(evaluatePromoPricing('1000', '750')).toEqual({
      hasPromoInput: true,
      hasValidPromo: true,
      discountPercent: 25,
      error: null,
    });
  });

  it('blocks negative promo discount rendering and submission when promoPrice >= price', async () => {
    const fetchMock = mockCourseApi();
    render(<EditCoursePage />);

    const promoInput = await screen.findByLabelText('ราคาโปรโมชั่น');
    fireEvent.change(promoInput, { target: { value: '1200' } });

    expect(screen.queryByText(/ลด -\d+%/)).toBeNull();
    expect(screen.getAllByText('ราคาโปรโมชั่นต้องน้อยกว่าราคาหลัก').length).toBeGreaterThan(0);

    const saveButton = screen.getByRole('button', { name: /บันทึกการเปลี่ยนแปลง/ }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);

    // Even a programmatic submit must not send a PUT request with invalid promo price.
    fireEvent.submit(document.getElementById('course-edit-form')!);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
  });

  it('tracks dirty state, guards navigation, warns before publish, and stays on page after save', async () => {
    const fetchMock = mockCourseApi();
    render(<EditCoursePage />);

    const titleInput = await screen.findByLabelText(/ชื่อคอร์ส/);
    expect(screen.getByText('บันทึกครบแล้ว')).toBeTruthy();
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);

    // Edit title -> becomes dirty
    fireEvent.change(titleInput, { target: { value: 'React สำหรับงานจริง (ปรับปรุง)' } });
    expect(screen.getByText('มีการแก้ไขที่ยังไม่บันทึก')).toBeTruthy();
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);

    // Clicking an in-app link holds navigation and shows confirmation dialog
    fireEvent.click(screen.getByRole('link', { name: /คอร์สทั้งหมด/ }));
    expect(await screen.findByText('ออกจากหน้านี้โดยไม่บันทึก')).toBeTruthy();
    expect(navMock.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'อยู่ต่อ' }));
    await waitFor(() => expect(screen.queryByText('ออกจากหน้านี้โดยไม่บันทึก')).toBeNull());

    // Clicking publish while dirty warns before opening the lifecycle confirm dialog
    fireEvent.click(screen.getByRole('button', { name: 'เผยแพร่คอร์ส' }));
    expect(await screen.findByText('มีการแก้ไขที่ยังไม่บันทึกก่อนเผยแพร่')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'กลับไปบันทึกก่อน' }));
    await waitFor(() => expect(screen.queryByText('มีการแก้ไขที่ยังไม่บันทึกก่อนเผยแพร่')).toBeNull());

    // Saving keeps operator on EditCoursePage and clears dirty state
    fireEvent.click(screen.getByRole('button', { name: /บันทึกการเปลี่ยนแปลง/ }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true);
    });
    expect(await screen.findByText('บันทึกครบแล้ว')).toBeTruthy();
    expect(navMock.push).not.toHaveBeenCalled();
    expect(toastMock.showToast).toHaveBeenCalledWith('บันทึกคอร์สสำเร็จ', 'success');
    await waitFor(() => expect(dispatchBeforeUnload().defaultPrevented).toBe(false));
  });
});

describe('W2.4b Lesson Edit & Manage Lessons unsaved guards and Thai glossary alignment', () => {
  it('guards unsaved edits on EditLessonPage and uses CONTEXT.md Thai labels', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          lesson: {
            id: 'lesson-1',
            title: 'บทนำ TypeScript',
            content: '<p>เริ่มต้น</p>',
            videoUrl: 'vid-1',
            videoDuration: 300,
            orderIndex: 100,
            isFreePreview: true,
            courseId: 'course-1',
          },
          position: 1,
          lessonCount: 4,
          sectionTitle: 'พื้นฐาน',
        }),
      ),
    );

    render(<EditLessonPage />);

    const titleInput = await screen.findByLabelText(/ชื่อบทเรียน/);
    expect(screen.getAllByText('บทเรียนทดลอง').length).toBeGreaterThan(0);
    expect(screen.getAllByText('แหล่งวิดีโอ').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ความยาว (นาที)').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Preview ฟรี|sample lesson|Video source/)).toBeNull();

    fireEvent.change(titleInput, { target: { value: 'บทนำ TypeScript ฉบับสมบูรณ์' } });
    expect(screen.getByText('มีการแก้ไขที่ยังไม่บันทึก')).toBeTruthy();
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole('link', { name: /กลับไปจัดการบทเรียน/ }));
    expect(await screen.findByText('ออกจากหน้านี้โดยไม่บันทึก')).toBeTruthy();
  });

  it('shows course title + Edit/Enrollments links, removes duplicate readiness card, and guards dirty Add Lesson dialog', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/admin/courses/course-1/lessons') {
          return jsonResponse({ lessons: [], sections: [] });
        }
        return jsonResponse({
          course: {
            title: 'Next.js Production Mastery',
            slug: 'nextjs-mastery',
            status: 'published',
          },
        });
      }),
    );

    render(<ManageLessonsPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Next.js Production Mastery' })).toBeTruthy();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/admin/courses/course-1/edit');
    expect(hrefs).toContain('/admin/courses/course-1/enrollments');
    // Duplicate readiness card removed
    expect(screen.queryByText('ความพร้อมของบทเรียน')).toBeNull();
    // Glossary-aligned Thai metric label
    expect(screen.getByText('บทเรียนทดลอง')).toBeTruthy();
    expect(screen.queryByText('Preview ฟรี')).toBeNull();

    // Open Add Lesson dialog, type a title, attempt to cancel -> discard guard appears
    fireEvent.click(screen.getAllByRole('button', { name: /เพิ่มบทเรียน/ })[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/ชื่อบทเรียน/), {
      target: { value: 'บทเรียนใหม่ที่ยังไม่บันทึก' },
    });
    expect(within(dialog).getByLabelText('แหล่งวิดีโอ')).toBeTruthy();
    expect(within(dialog).getByLabelText('ความยาว (นาที)')).toBeTruthy();
    expect(within(dialog).queryByText(/sample lesson/i)).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: 'ยกเลิก' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    expect(within(confirmDialog).getByText('ปิดหน้าต่างโดยไม่บันทึกบทเรียน')).toBeTruthy();

    // Choosing to stay keeps the typed title intact
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'กลับไปแก้ไขต่อ' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect((within(screen.getByRole('dialog')).getByLabelText(/ชื่อบทเรียน/) as HTMLInputElement).value).toBe(
      'บทเรียนใหม่ที่ยังไม่บันทึก',
    );

    // Confirming discard closes the Add Lesson dialog
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'ยกเลิก' }));
    const confirmAgain = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirmAgain).getByRole('button', { name: 'ปิดและทิ้งข้อมูล' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('W2.4b RichTextEditor toolbar a11y, Undo/Redo, styles, and link URL validation', () => {
  it('validates allowed link protocols and rejects unsafe schemes', () => {
    expect(validateEditorLinkUrl('https://milerdev.com/courses')).toEqual({
      ok: true,
      url: 'https://milerdev.com/courses',
    });
    expect(validateEditorLinkUrl('http://example.com')).toEqual({
      ok: true,
      url: 'http://example.com',
    });
    expect(validateEditorLinkUrl('mailto:hello@milerdev.com')).toEqual({
      ok: true,
      url: 'mailto:hello@milerdev.com',
    });
    expect(validateEditorLinkUrl('/courses/react')).toEqual({
      ok: true,
      url: '/courses/react',
    });
    expect(validateEditorLinkUrl('')).toEqual({ ok: true, url: '' });

    expect(validateEditorLinkUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateEditorLinkUrl('data:text/html,<script>alert(1)</script>').ok).toBe(false);
    expect(validateEditorLinkUrl('//evil.example.com').ok).toBe(false);
    expect(validateEditorLinkUrl('not-a-valid-url').ok).toBe(false);
  });

  it('renders accessible Thai toolbar with Undo/Redo, focus ring, token-based styles, and validates link URL in dialog', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <>
        <span id="rte-label">เนื้อหาบทเรียน</span>
        <RichTextEditor labelledBy="rte-label" content="<p>เริ่มต้น</p>" onChange={vi.fn()} />
      </>,
    );

    const toolbar = await screen.findByRole('toolbar', { name: 'เครื่องมือจัดรูปแบบข้อความ' });
    expect(within(toolbar).getByRole('button', { name: 'เลิกทำ' })).toBeTruthy();
    expect(within(toolbar).getByRole('button', { name: 'ทำซ้ำ' })).toBeTruthy();
    expect(within(toolbar).getByRole('button', { name: 'ตัวหนา' })).toBeTruthy();
    expect(within(toolbar).getByRole('button', { name: 'เพิ่มหรือแก้ไขลิงก์' })).toBeTruthy();
    expect(toolbar.textContent).not.toContain('🔗');
    expect(toolbar.textContent).not.toContain('❌');

    // Focus-within ring on container
    const wrapper = toolbar.parentElement!;
    expect(wrapper.className).toContain('focus-within:ring-2');
    expect(wrapper.className).toContain('focus-within:ring-ring');

    // Styles live in a static stylesheet using Design System v2 variables without raw hex colors or Fira Code
    expect(container.querySelector('style')).toBeNull();
    const editorCss = readFileSync(resolve(process.cwd(), 'src/components/admin/rich-text-editor.css'), 'utf8');
    expect(editorCss).toContain('var(--font-code)');
    expect(editorCss).toContain('var(--navy)');
    expect(editorCss).toContain('font-size: 0.8125rem;');
    expect(editorCss).not.toContain('Fira Code');
    expect(editorCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    // Link dialog rejects javascript: URL and keeps dialog open with Thai error
    await user.click(within(toolbar).getByRole('button', { name: 'เพิ่มหรือแก้ไขลิงก์' }));
    const linkDialog = await screen.findByRole('dialog');
    const urlInput = within(linkDialog).getByLabelText('URL ปลายทาง');
    await user.type(urlInput, 'javascript:alert(1)');
    await user.click(within(linkDialog).getByRole('button', { name: 'บันทึกลิงก์' }));

    expect(await within(linkDialog).findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();

    // Entering a valid https URL closes the dialog
    await user.clear(urlInput);
    await user.type(urlInput, 'https://milerdev.com');
    await user.click(within(linkDialog).getByRole('button', { name: 'บันทึกลิงก์' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('supports Undo and Redo via toolbar buttons after editing content', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <span id="rte-undo-label">เนื้อหา</span>
        <RichTextEditor labelledBy="rte-undo-label" content="<p>เริ่มต้น</p>" onChange={onChange} />
      </>,
    );

    const toolbar = await screen.findByRole('toolbar', { name: 'เครื่องมือจัดรูปแบบข้อความ' });
    const undoBtn = within(toolbar).getByRole('button', { name: 'เลิกทำ' }) as HTMLButtonElement;
    const redoBtn = within(toolbar).getByRole('button', { name: 'ทำซ้ำ' }) as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);
    expect(redoBtn.disabled).toBe(true);

    // Toggle Heading 2 to produce an undoable history step
    await user.click(within(toolbar).getByRole('button', { name: 'หัวข้อระดับ 2' }));
    await waitFor(() => expect(undoBtn.disabled).toBe(false));
    expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('<h2>เริ่มต้น</h2>'));

    await user.click(undoBtn);
    await waitFor(() => expect(redoBtn.disabled).toBe(false));
    expect(onChange).toHaveBeenLastCalledWith('<p>เริ่มต้น</p>');

    await user.click(redoBtn);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('<h2>เริ่มต้น</h2>')));
  });
});

describe('W2.4b DraggableLessonList touch ergonomics, Move Up/Down, filter pause note, and row decluttering', () => {
  const sampleLessons: Lesson[] = [
    {
      id: 'l-1',
      title: 'บทที่ 1 พื้นฐาน',
      content: '<p>เนื้อหา</p>',
      videoUrl: 'video-1',
      videoDuration: 300,
      orderIndex: 100,
      isFreePreview: true,
    },
    {
      id: 'l-2',
      title: 'บทที่ 2 State',
      content: '<p>เนื้อหา</p>',
      videoUrl: null,
      videoDuration: null,
      orderIndex: 200,
      isFreePreview: false,
    },
  ];

  it('adds touch-none grab classes, lesson-specific aria-label, Move Up/Down reordering, and overflow delete menu', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    const onStructureChange = vi.fn();
    const onDelete = vi.fn();

    render(
      <DraggableLessonList
        lessons={sampleLessons}
        courseId="course-1"
        onDelete={onDelete}
        onStructureChange={onStructureChange}
      />,
    );

    // Drag handles carry touch-none cursor-grab active:cursor-grabbing and lesson-specific aria-label
    const handle1 = screen.getByRole('button', { name: 'ย้ายลำดับบทเรียน บทที่ 1 พื้นฐาน' });
    expect(handle1.className).toContain('touch-none');
    expect(handle1.className).toContain('cursor-grab');
    expect(handle1.className).toContain('active:cursor-grabbing');

    // Glossary-aligned Thai label instead of Preview ฟรี
    expect(screen.getByText('บทเรียนทดลอง')).toBeTruthy();
    expect(screen.queryByText('Preview ฟรี')).toBeNull();

    // No repeated solid-red destructive Delete button directly on rows; delete lives in overflow menu
    expect(screen.queryByRole('button', { name: 'ลบ' })).toBeNull();

    // Move Up on first lesson is disabled; Move Down reorders via API
    const moveUp1 = screen.getByRole('button', { name: 'เลื่อนบทเรียน บทที่ 1 พื้นฐาน ขึ้น' }) as HTMLButtonElement;
    const moveDown1 = screen.getByRole('button', { name: 'เลื่อนบทเรียน บทที่ 1 พื้นฐาน ลง' }) as HTMLButtonElement;
    expect(moveUp1.disabled).toBe(true);
    expect(moveDown1.disabled).toBe(false);

    await user.click(moveDown1);
    expect(onStructureChange).toHaveBeenCalledTimes(1);
    expect(onStructureChange.mock.calls[0][0].lessons.map((l: Lesson) => l.id)).toEqual(['l-2', 'l-1']);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/courses/course-1/lessons/reorder',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ unsectionedLessonIds: ['l-2', 'l-1'], sections: [] }),
      }),
    );

    // Overflow menu exposes destructive ลบบทเรียน
    await user.click(screen.getByRole('button', { name: 'ตัวเลือกเพิ่มเติมของบทเรียน บทที่ 1 พื้นฐาน' }));
    await user.click(await screen.findByRole('menuitem', { name: 'ลบบทเรียน' }));
    expect(onDelete).toHaveBeenCalledWith('l-1');
  });

  it('shows inline reorder-paused notice while filtering and uses Thai inline video editor labels', async () => {
    const user = userEvent.setup();
    render(
      <DraggableLessonList
        lessons={sampleLessons}
        courseId="course-1"
        onDelete={vi.fn()}
        onStructureChange={vi.fn()}
      />,
    );

    // Inline video editor labels in Thai
    await user.click(screen.getByRole('button', { name: 'แก้วิดีโอ' }));
    expect(screen.getByLabelText('แหล่งวิดีโอ')).toBeTruthy();
    expect(screen.getByLabelText('ความยาว (นาที)')).toBeTruthy();
    expect(screen.queryByText('Video source')).toBeNull();
    expect(screen.queryByText('Duration')).toBeNull();

    // Search activates filter -> inline pause note appears and Move buttons disable
    await user.type(screen.getByLabelText('ค้นหาบทเรียน'), 'State');
    expect(screen.getByRole('status').textContent).toContain('หยุดการจัดลำดับชั่วคราว');
    expect((screen.getByRole('button', { name: 'เลื่อนบทเรียน บทที่ 2 State ขึ้น' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps lesson row mounted across videoUrl and videoDuration updates (stable React key)', () => {
    const { rerender } = render(
      <DraggableLessonList
        lessons={sampleLessons}
        courseId="course-1"
        onDelete={vi.fn()}
        onStructureChange={vi.fn()}
      />,
    );

    const rowCardBefore = screen.getByRole('button', { name: 'ย้ายลำดับบทเรียน บทที่ 1 พื้นฐาน' }).closest('[data-slot="card"]');
    expect(rowCardBefore).toBeTruthy();

    rerender(
      <DraggableLessonList
        lessons={[
          { ...sampleLessons[0], videoUrl: 'video-updated', videoDuration: 420 },
          sampleLessons[1],
        ]}
        courseId="course-1"
        onDelete={vi.fn()}
        onStructureChange={vi.fn()}
      />,
    );

    const rowCardAfter = screen.getByRole('button', { name: 'ย้ายลำดับบทเรียน บทที่ 1 พื้นฐาน' }).closest('[data-slot="card"]');
    expect(rowCardAfter).toBe(rowCardBefore);
  });
});

describe('W2.4b TagSelector courseCount confirmation and touch target', () => {
  it('uses >= 36px/44px delete button and displays courseCount impact in the confirmation dialog', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          tags: [
            { id: 't-react', name: 'React', slug: 'react', courseCount: 5 },
            { id: 't-empty', name: 'Unused', slug: 'unused', courseCount: 0 },
          ],
        }),
      ),
    );

    render(<TagSelector selectedTagIds={[]} onChange={vi.fn()} />);

    await screen.findByRole('button', { name: 'React' });
    await user.click(screen.getByRole('button', { name: 'จัดการลบแท็ก' }));

    const deleteBtn = screen.getByRole('button', { name: 'ลบแท็ก React' });
    expect(deleteBtn.className).toContain('size-11');
    expect(deleteBtn.className).toContain('sm:size-9');
    expect(deleteBtn.getAttribute('data-size')).not.toBe('icon-xs');

    await user.click(deleteBtn);
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/กำลังใช้งานอยู่ใน 5 คอร์ส/)).toBeTruthy();
    expect(within(dialog).getByText('React (5 คอร์ส)')).toBeTruthy();
  });
});

describe('W2.4b ImageUpload client-side 10MB and MIME pre-validation', () => {
  it('validates MIME types and 10MB file size limit purely', () => {
    const okPng = new File([new Uint8Array(1024)], 'cover.png', { type: 'image/png' });
    expect(validateImageUploadFile(okPng)).toBeNull();

    const badMime = new File(['hello'], 'script.svg', { type: 'image/svg+xml' });
    expect(validateImageUploadFile(badMime)).toContain('JPG, PNG, WEBP หรือ GIF');

    const tooLarge = new File([new Uint8Array(16)], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(tooLarge, 'size', { value: MAX_IMAGE_UPLOAD_BYTES + 1 });
    expect(validateImageUploadFile(tooLarge)).toContain('10MB');
  });

  it('rejects unsupported MIME types and >10MB files before calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = render(<ImageUpload value="" onChange={vi.fn()} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    const pdfFile = new File(['%PDF'], 'doc.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('JPG, PNG, WEBP หรือ GIF');
    expect(fetchMock).not.toHaveBeenCalled();

    const oversizedImage = new File([new Uint8Array(32)], 'banner.webp', { type: 'image/webp' });
    Object.defineProperty(oversizedImage, 'size', { value: MAX_IMAGE_UPLOAD_BYTES + 1024 });
    fireEvent.change(fileInput, { target: { files: [oversizedImage] } });

    expect(screen.getByRole('alert').textContent).toContain('10MB');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
