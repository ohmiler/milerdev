// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const gsapMock = vi.hoisted(() => ({
  loop: { play: vi.fn(), pause: vi.fn(), kill: vi.fn(), progress: vi.fn(() => ({ kill: vi.fn() })) },
  loaded: vi.fn(),
}));

vi.mock('gsap', () => {
  gsapMock.loaded();
  return { gsap: { to: () => gsapMock.loop, from: () => gsapMock.loop, quickTo: () => vi.fn() } };
});
vi.mock('next/font/google', () => ({ Montserrat: () => ({ className: 'slogan-font' }) }));

import HomeClosing from '@/components/home/HomeClosing';
import HomeHero from '@/components/home/HomeHero';
import { setMotionPaused } from '@/components/home/scene/motion-paused';
import { WAVE_FIELDS, wavePath } from '@/components/home/scene/wave-path';

let reducedMotion = false;
let frames: FrameRequestCallback[] = [];

const runFrame = (now: number) => act(() => { for (const frame of frames.splice(0)) frame(now); });
const drawnWaves = (root: ParentNode) => [...root.querySelectorAll('[data-wave]')].map((wave) => wave.getAttribute('d'));

beforeEach(() => {
  reducedMotion = false;
  frames = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') ? reducedMotion : false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  // Everything is on screen as soon as it is watched.
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private readonly report: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() { this.report([{ isIntersecting: true }]); }
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  act(() => setMotionPaused(false));
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('Home hero', () => {
  it('is complete in the HTML the server sends, before any script runs', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToString(<HomeHero><button type="button">ปุ่มหลัก</button></HomeHero>);

    const hero = within(page);
    expect(hero.getByRole('heading', { level: 1, name: 'Build Beyond Code.' }).getAttribute('lang')).toBe('en');
    expect(hero.getByRole('img', { name: /จารย์โอม ปฏิภาณ เพ็งเภา/ })).toBeTruthy();
    expect(hero.getByText('สร้างซอฟต์แวร์')).toBeTruthy();
    expect(hero.getByRole('button', { name: 'ปุ่มหลัก' })).toBeTruthy();
    // The tool icons are decoration beside a page that names the tools in its courses.
    expect(hero.getAllByRole('img')).toHaveLength(1);
  });
});

describe('moving scenes', () => {
  it('stop and start together from either button', async () => {
    const { container } = render(
      <>
        <HomeHero>{null}</HomeHero>
        <HomeClosing bundlePriceFormatted="฿2,990" freeLessonHref="/courses/html/learn/1" onSale />
      </>,
    );
    await waitFor(() => expect(container.querySelectorAll('[data-waves-drawn]')).toHaveLength(2));
    await waitFor(() => expect(gsapMock.loop.play).toHaveBeenCalled());

    const before = drawnWaves(container);
    runFrame(100); runFrame(140); runFrame(180); runFrame(220);
    expect(drawnWaves(container)).not.toEqual(before);

    act(() => screen.getAllByRole('button', { name: 'หยุดภาพเคลื่อนไหว' })[1].click());
    expect(screen.getAllByRole('button', { name: 'เล่นภาพเคลื่อนไหว' })).toHaveLength(2);
    expect(container.querySelectorAll('.motion-scene[data-paused]')).toHaveLength(2);
    expect(gsapMock.loop.pause).toHaveBeenCalled();
    const stopped = drawnWaves(container);
    runFrame(300); runFrame(340); runFrame(380);
    expect(drawnWaves(container)).toEqual(stopped);

    act(() => screen.getAllByRole('button', { name: 'เล่นภาพเคลื่อนไหว' })[0].click());
    runFrame(400); runFrame(440); runFrame(480); runFrame(520);
    expect(drawnWaves(container)).not.toEqual(stopped);
  });

  it('draw one still picture and load no animation library when the visitor asks for less motion', async () => {
    reducedMotion = true;
    vi.resetModules();
    const { container } = render(<HomeHero>{null}</HomeHero>);
    await waitFor(() => expect(container.querySelector('[data-waves-drawn]')).toBeTruthy());

    expect(drawnWaves(container).every((path) => path?.startsWith('M'))).toBe(true);
    expect(frames).toEqual([]);
    expect(gsapMock.loaded).not.toHaveBeenCalled();
    // Nothing moves, so there is nothing to stop.
    expect(container.querySelector('.scene-pause')?.className).toContain('motion-reduce:hidden');
  });
});

describe('closing band', () => {
  it('leads to the courses and the first free lesson, and names the bundle price when there is one', () => {
    const { rerender } = render(<HomeClosing bundlePriceFormatted="฿2,990" freeLessonHref="/courses/html/learn/1" onSale />);

    expect(screen.getByRole('heading', { level: 2, name: 'เริ่มจากบทแรกวันนี้' })).toBeTruthy();
    expect(screen.getByText(/ในราคา ฿2,990/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ดูคอร์สลดราคา' }).getAttribute('href')).toBe('/courses');
    expect(screen.getByRole('link', { name: 'ดูบทเรียนแรกฟรี' }).getAttribute('href')).toBe('/courses/html/learn/1');

    rerender(<HomeClosing bundlePriceFormatted={null} freeLessonHref={null} onSale={false} />);
    expect(screen.getByText('ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรกที่ใช่')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ดูคอร์สทั้งหมด' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'ดูบทเรียนแรกฟรี' })).toBeNull();
  });
});

describe('wave lines', () => {
  const heights = (path: string) => [...path.matchAll(/[ML]-?\d+ (-?[\d.]+)/g)].map((match) => Number(match[1]));

  it('span the whole width and stay inside their band at any moment', () => {
    for (const field of Object.values(WAVE_FIELDS)) {
      for (const time of [0, 7.3, 600]) {
        for (let line = 0; line < field.lines; line += 1) {
          const path = wavePath(field, line, time);
          expect(path).toMatch(/^M-24 /);
          const ys = heights(path);
          expect(ys.length).toBeGreaterThan(field.width / field.step);
          expect(Math.min(...ys)).toBeGreaterThan(0);
          expect(Math.max(...ys)).toBeLessThan(field.height);
        }
      }
    }
  });

  it('lean towards the pointer near it and stay put far away', () => {
    const field = WAVE_FIELDS.hero;
    const calm = heights(wavePath(field, 0, 0));
    const pulled = heights(wavePath(field, 0, 0, { x: 720, y: field.middle + 60 }));
    const at = (x: number) => x / field.step + 1;

    expect(Math.abs(pulled[at(720)] - (field.middle + 60))).toBeLessThan(Math.abs(calm[at(720)] - (field.middle + 60)));
    expect(pulled[at(0)]).toBeCloseTo(calm[at(0)], 0);
  });
});
