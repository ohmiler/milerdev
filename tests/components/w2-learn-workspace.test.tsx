// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navMocks = vi.hoisted(() => ({
  push: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  redirect: vi.fn((destination: string) => {
    throw new Error(`NEXT_REDIRECT:${destination}`);
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: navMocks.push }),
  notFound: navMocks.notFound,
  redirect: navMocks.redirect,
}));

vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: null }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('next/image', () => ({
  default: ({ src, alt, ...rest }: { src: string; alt: string; [key: string]: unknown }) => (
    <img src={src} alt={alt} {...rest} />
  ),
}));

vi.mock('@/components/ui/Toast', () => ({ showToast: vi.fn() }));
vi.mock('@/components/video/BunnyPlayer', () => ({ default: () => <div data-testid="player" /> }));

import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  getLearningWorkspaceProjection,
  type LearningWorkspaceStore,
} from '@/lib/learning/workspace';
import EmptyCourseWorkspace from '@/app/courses/[slug]/learn/EmptyCourseWorkspace';
import LearnPage from '@/app/courses/[slug]/learn/page';
import LearnPageClient from '@/components/course/LearnPageClient';
import LearningCurriculum from '@/components/course/LearningCurriculum';
import LearningNavbar from '@/components/course/LearningNavbar';
import LessonList from '@/components/course/LessonList';

const readSource = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

function createStoreWithContent(content: string | null): LearningWorkspaceStore {
  return {
    async readCourse() {
      return { id: 'course-1', slug: 'typescript-pro', title: 'TypeScript Pro', status: 'published' };
    },
    async readLessonAccess() {
      return { id: 'lesson-1', courseId: 'course-1', isFreePreview: true };
    },
    async readAuthorizedLesson() {
      return {
        id: 'lesson-1',
        courseId: 'course-1',
        title: 'Server Highlighting',
        content,
        videoUrl: null,
        videoDuration: 180,
        isFreePreview: true,
      };
    },
    async hasEnrollment() {
      return true;
    },
    async readCurriculum() {
      return [
        { id: 'lesson-1', title: 'Server Highlighting', videoDuration: 180, isFreePreview: true },
      ];
    },
    async readProgress() {
      return [];
    },
  };
}

const sampleLessons = [
  {
    id: 'lesson-1',
    title: 'บทเรียนที่หนึ่งซึ่งมีชื่อภาษาไทยค่อนข้างยาวเพื่อตรวจสอบการขึ้นสองบรรทัดอย่างสวยงาม',
    videoDuration: 245,
    isFreePreview: true,
    sectionId: null,
    sectionTitle: null,
  },
  {
    id: 'lesson-2',
    title: 'บทเรียนทดลองแบบไม่มีความยาววิดีโอ',
    videoDuration: null,
    isFreePreview: true,
    sectionId: null,
    sectionTitle: null,
  },
  {
    id: 'lesson-3',
    title: 'บทเรียนสำหรับผู้ลงทะเบียนแล้ว',
    videoDuration: 300,
    isFreePreview: false,
    sectionId: null,
    sectionTitle: null,
  },
];

describe('W2.2 server-side lesson highlighting and client bundle boundary', () => {
  it('highlights code blocks and preserves safe img and del tags server-side while stripping XSS', async () => {
    const rawHtml = [
      '<h1>หัวข้อบทเรียน</h1>',
      '<p>เปลี่ยนจาก <del>var</del> เป็น <code>const</code></p>',
      '<p><img src="https://milerdev.b-cdn.net/diagram.png" alt="Flow" /></p>',
      '<pre><code class="language-ts">const total: number = 42;</code></pre>',
      '<script>alert("xss")</script>',
      '<img src="javascript:alert(1)" onerror="alert(1)" />',
      '<a href="javascript:alert(2)">unsafe link</a>',
    ].join('');

    const projection = await getLearningWorkspaceProjection(
      { memberId: 'member-1', courseSlug: 'typescript-pro', lessonId: 'lesson-1' },
      createStoreWithContent(rawHtml),
    );

    expect(projection.kind).toBe('ready');
    if (projection.kind !== 'ready') return;

    const html = projection.currentLesson.content ?? '';
    expect(html).toContain('<pre data-language="ts"><code>');
    expect(html).toContain('hljs-keyword');
    expect(html).toContain('hljs-number');
    expect(html).toContain('<del>var</del>');
    expect(html).toContain('<img src="https://milerdev.b-cdn.net/diagram.png" alt="Flow" />');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('onerror');
  });

  it('returns null from workspace projection for empty rich-text paragraphs', async () => {
    const projection = await getLearningWorkspaceProjection(
      { memberId: 'member-1', courseSlug: 'typescript-pro', lessonId: 'lesson-1' },
      createStoreWithContent('<p><br></p><p>&nbsp;</p>'),
    );

    expect(projection.kind).toBe('ready');
    if (projection.kind !== 'ready') return;
    expect(projection.currentLesson.content).toBeNull();
  });

  it('keeps sanitize-html, lowlight, and server-only lesson-content out of client LearnPageClient', () => {
    const clientSource = readSource('src/components/course/LearnPageClient.tsx');
    const lessonContentSource = readSource('src/lib/learning/lesson-content.ts');
    const globalsCss = readSource('src/app/globals.css');

    expect(lessonContentSource).toContain("import 'server-only';");
    expect(clientSource).not.toContain('sanitize-html');
    expect(clientSource).not.toContain('lowlight');
    expect(clientSource).not.toContain('highlight.js');
    expect(clientSource).not.toContain('@/lib/security/sanitize');
    expect(clientSource).not.toContain('@/lib/learning/lesson-content');

    // Verify unified .lesson-content styling and prose-only 72ch scope in globals.css
    expect(globalsCss).toContain('.lesson-content pre .hljs-keyword');
    expect(globalsCss).toContain('overscroll-behavior-inline: contain;');
    expect(globalsCss).toContain('background: var(--navy);');
    expect(globalsCss).toMatch(/\.lesson-content p,\s*\.lesson-content ul,\s*\.lesson-content ol,\s*\.lesson-content blockquote\s*\{\s*max-width: 72ch;/);
  });
});

describe('W2.2 copy-code buttons, Ctrl+B mobile sheet, and decorative lock icons', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
  });

  it('enhances <pre> code blocks in .lesson-content with an accessible copy-code button that copies text and resets', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const highlightedHtml = [
      '<p>ตัวอย่างโค้ด TypeScript</p>',
      '<pre data-language="ts"><code><span class="hljs-keyword">const</span> greeting = <span class="hljs-string">&quot;สวัสดี&quot;</span>;</code></pre>',
    ].join('');

    const { container } = render(
      <LearnPageClient
        course={{ id: 'course-1', slug: 'typescript-pro', title: 'TypeScript Pro' }}
        currentLesson={{
          id: 'lesson-1',
          title: 'Server Highlighting',
          content: highlightedHtml,
          videoUrl: null,
          videoDuration: 180,
          isFreePreview: true,
        }}
        allLessons={sampleLessons}
        prevLesson={null}
        nextLesson={sampleLessons[1]}
        currentIndex={0}
        isEnrolled
        canTrackProgress
        completedLessonIds={[]}
        currentProgress={{ completed: false, watchTimeSeconds: 0 }}
      />,
    );

    const copyButton = await screen.findByRole('button', { name: 'คัดลอกโค้ด' });
    expect(container.querySelector('.lesson-code-lang')?.textContent).toBe('ts');
    const enhancedPre = container.querySelector('pre[data-code-enhanced="true"]');
    expect(enhancedPre).toBeTruthy();
    expect(enhancedPre?.getAttribute('tabindex')).toBe('0');
    expect(enhancedPre?.getAttribute('role')).toBe('region');
    expect(enhancedPre?.getAttribute('aria-label')).toBe('บล็อกโค้ด ts');

    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(copyButton);
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith('const greeting = "สวัสดี";');
    expect(copyButton.textContent).toBe('คัดลอกแล้ว');
    expect(copyButton.getAttribute('data-copied')).toBe('true');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(copyButton.textContent).toBe('คัดลอกโค้ด');
    expect(copyButton.getAttribute('data-copied')).toBeNull();
  });

  it('toggles the mobile curriculum Sheet with Ctrl+B / Cmd+B below lg without mutating desktop collapsed state', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches: query.includes('max-width: 1023.98px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    render(
      <LearnPageClient
        course={{ id: 'course-1', slug: 'typescript-pro', title: 'TypeScript Pro' }}
        currentLesson={{
          id: 'lesson-1',
          title: 'Server Highlighting',
          content: null,
          videoUrl: null,
          videoDuration: 180,
          isFreePreview: true,
        }}
        allLessons={sampleLessons}
        prevLesson={null}
        nextLesson={sampleLessons[1]}
        currentIndex={0}
        isEnrolled
        canTrackProgress
        completedLessonIds={[]}
        currentProgress={{ completed: false, watchTimeSeconds: 0 }}
      />,
    );

    const desktopToggle = screen.getByRole('button', { name: 'รายการบทเรียน' });
    expect(desktopToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(desktopToggle.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(window, { key: 'b', metaKey: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(desktopToggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('marks the decorative Lock icon in the locked-lesson alert dialog as aria-hidden', async () => {
    render(
      <LearnPageClient
        course={{ id: 'course-1', slug: 'typescript-pro', title: 'TypeScript Pro' }}
        currentLesson={{
          id: 'lesson-2',
          title: sampleLessons[1].title,
          content: null,
          videoUrl: null,
          videoDuration: null,
          isFreePreview: true,
        }}
        allLessons={sampleLessons}
        prevLesson={sampleLessons[0]}
        nextLesson={sampleLessons[2]}
        currentIndex={1}
        isEnrolled={false}
        canTrackProgress={false}
        completedLessonIds={[]}
        currentProgress={{ completed: false, watchTimeSeconds: 0 }}
      />,
    );

    const lessonNav = screen.getByRole('navigation', { name: 'เปลี่ยนบทเรียน' });
    const lockedNextButton = within(lessonNav).getByRole('button', { name: /บทเรียนสำหรับผู้ลงทะเบียนแล้ว/ });
    fireEvent.click(lockedNextButton);

    const dialog = await screen.findByRole('alertdialog');
    const lockSvg = dialog.querySelector('svg');
    expect(lockSvg?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('W2.2 LessonList, LearningCurriculum, LearningNavbar, and EmptyCourseWorkspace UX', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(cleanup);

  it('wraps lesson titles to line-clamp-2, preserves numbers on completed rows, drops redundant เปิด, and aligns preview copy', () => {
    render(
      <LessonList
        lessons={sampleLessons}
        courseSlug="typescript-pro"
        currentLessonId="lesson-2"
        isEnrolled={false}
        completedLessonIds={new Set(['lesson-1'])}
      />,
    );

    const completedLink = screen.getByRole('link', { name: new RegExp(sampleLessons[0].title) });
    const titleEl = completedLink.querySelector('strong');
    expect(titleEl?.className).toContain('line-clamp-2');
    expect(titleEl?.className).not.toContain('truncate');
    expect(within(completedLink).getByText('01')).toBeTruthy();
    expect(within(completedLink).getByText('จบแล้ว')).toBeTruthy();
    expect(completedLink.querySelector('svg[aria-hidden="true"]')).toBeTruthy();

    const currentLink = screen.getByRole('link', { current: 'page' });
    expect(within(currentLink).getByText('02')).toBeTruthy();
    expect(within(currentLink).getByText('บทเรียนทดลอง')).toBeTruthy();
    expect(currentLink.textContent).not.toContain('ทดลองเรียนฟรี');
  });

  it('drops redundant เปิด on unlocked uncompleted rows and uses Lucide chevron icons for pagination', () => {
    const manyLessons = Array.from({ length: 24 }, (_, idx) => ({
      id: `lesson-${idx + 1}`,
      title: `บทเรียนที่ ${idx + 1}`,
      videoDuration: 120,
      isFreePreview: true,
    }));

    render(
      <LessonList
        lessons={manyLessons}
        courseSlug="typescript-pro"
        currentLessonId="lesson-1"
        isEnrolled
      />,
    );

    const uncompletedLink = screen.getAllByRole('link').find(
      (link) => link.getAttribute('href') === '/courses/typescript-pro/learn/lesson-2',
    );
    expect(uncompletedLink).toBeTruthy();
    expect(uncompletedLink?.textContent).not.toContain('เปิด');

    const prevPageBtn = screen.getByRole('button', { name: 'หน้าบทเรียนก่อนหน้า' });
    const nextPageBtn = screen.getByRole('button', { name: 'หน้าบทเรียนถัดไป' });
    expect(prevPageBtn.textContent).not.toContain('←');
    expect(nextPageBtn.textContent).not.toContain('→');
    expect(prevPageBtn.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(nextPageBtn.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  });

  it('exposes name/autoComplete, inline InputGroup clear button, and empty-search clear CTA', () => {
    const onSearchChange = vi.fn();

    render(
      <LearningCurriculum
        courseSlug="typescript-pro"
        courseTitle="TypeScript Pro"
        lessons={sampleLessons}
        currentLessonId="lesson-1"
        isEnrolled
        completedLessonIds={new Set()}
        completedCount={0}
        progressPercent={0}
        searchQuery="ไม่พบแน่นอน"
        onSearchChange={onSearchChange}
        onLockedClick={vi.fn()}
      />,
    );

    const searchInput = screen.getByRole('searchbox', { name: 'ค้นหาบทเรียน' });
    expect(searchInput.getAttribute('name')).toBe('lesson-search');
    expect(searchInput.getAttribute('autocomplete')).toBe('off');

    const inlineClear = screen.getByRole('button', { name: 'ล้างคำค้น' });
    expect(inlineClear.closest('[data-slot="input-group-addon"]')).toBeTruthy();
    fireEvent.click(inlineClear);
    expect(onSearchChange).toHaveBeenCalledWith('');

    onSearchChange.mockClear();
    const emptyClearCta = screen.getByRole('button', { name: 'ล้างคำค้นหา' });
    expect(emptyClearCta.closest('[data-slot="empty"]')).toBeTruthy();
    fireEvent.click(emptyClearCta);
    expect(onSearchChange).toHaveBeenCalledWith('');
  });

  it('upgrades desktop sidebar toggle to 44px size="icon" and hides the stray mobile divider in LearningNavbar', () => {
    const { container } = render(
      <LearningNavbar
        courseSlug="typescript-pro"
        courseTitle="TypeScript Pro"
        lessonTitle="บทเรียนแรก"
        currentIndex={0}
        totalCount={3}
        progressPercent={33}
        isEnrolled
        sidebarCollapsed={false}
        onToggleSidebar={vi.fn()}
        onOpenSidebar={vi.fn()}
      />,
    );

    const desktopToggle = screen.getByRole('button', { name: 'รายการบทเรียน' });
    expect(desktopToggle.getAttribute('aria-expanded')).toBe('true');
    expect(desktopToggle.getAttribute('data-size')).toBe('icon');

    const divider = container.querySelector('div.w-px.bg-border');
    expect(divider?.className).toContain('hidden');
    expect(divider?.className).toContain('sm:block');
  });

  it('renders the MilerDev wordmark and text-h2 heading in EmptyCourseWorkspace', () => {
    const { container } = render(
      <EmptyCourseWorkspace
        courseTitle="TypeScript Pro"
        courseSlug="typescript-pro"
        paymentSuccess={false}
      />,
    );

    const brand = screen.getByRole('link', { name: 'MilerDev' });
    expect(brand.getAttribute('href')).toBe('/dashboard');
    expect(brand.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(container.textContent).not.toContain('MD');

    const heading = screen.getByRole('heading', { level: 1, name: 'คอร์สนี้ยังไม่มีบทเรียนที่เปิดให้เรียน' });
    expect(heading.className).toContain('text-h2');
  });
});

describe('W2.2 /courses/[slug]/learn access-denied redirect behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: 'member-1' } } as never);
  });

  function mockCourseAndEnrollment(
    courseRow: { id: string; slug: string; title: string; status: string } | null,
    enrollmentRow: { id: string } | null,
  ) {
    // The page reads the course with the member's enrollment, the lesson order and their progress together.
    const rows = (result: unknown[]) => {
      const query = Object.assign(Promise.resolve(result), {
        from: () => query, leftJoin: () => query, innerJoin: () => query, where: () => query, orderBy: () => query, limit: () => query,
      });
      return query as never;
    };
    vi.mocked(db.select)
      .mockReturnValueOnce(rows(courseRow ? [{ ...courseRow, enrollmentId: enrollmentRow?.id ?? null }] : []))
      .mockReturnValueOnce(rows([]))
      .mockReturnValueOnce(rows([]));
  }

  it('redirects an unenrolled signed-in member on a published course to /courses/[slug]?access=denied', async () => {
    mockCourseAndEnrollment(
      { id: 'course-1', slug: 'typescript-pro', title: 'TypeScript Pro', status: 'published' },
      null,
    );

    await expect(
      LearnPage({
        params: Promise.resolve({ slug: 'typescript-pro' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow('NEXT_REDIRECT:/courses/typescript-pro?access=denied');

    expect(navMocks.redirect).toHaveBeenCalledWith('/courses/typescript-pro?access=denied');
    expect(navMocks.notFound).not.toHaveBeenCalled();
  });

  it('returns notFound for a missing course or an unpublished course without enrollment', async () => {
    mockCourseAndEnrollment(null, null);

    await expect(
      LearnPage({
        params: Promise.resolve({ slug: 'missing-course' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');

    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: 'member-1' } } as never);
    mockCourseAndEnrollment(
      { id: 'course-draft', slug: 'draft-course', title: 'Draft', status: 'draft' },
      null,
    );

    await expect(
      LearnPage({
        params: Promise.resolve({ slug: 'draft-course' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');

    expect(navMocks.redirect).not.toHaveBeenCalled();
  });
});
