import { createAurora, type Aurora } from './aurora';
import { WAVE_FIELDS, wavePath, type WaveFieldName } from './wave-path';

export type RunningScene = {
  setPaused: (paused: boolean) => void;
  stop: () => void;
};

/** Frames watched before deciding whether this machine can afford the shader, and what counts as a slow one. */
const TRIAL_FRAMES = 120;
const SLOW_FRAME_MS = 40;
/** `--navy` as the shader wants it. */
const GROUND: [number, number, number] = [5 / 255, 7 / 255, 11 / 255];

type Loop = { play: () => unknown; pause: () => unknown; kill: () => unknown };

/**
 * Moves one scene (ADR 0031): the wave lines, the aurora where there is a canvas for it, the layers that follow
 * the pointer and the floating icons. The markup is already complete without it, so nothing here is needed to
 * read or use the page. It rests while the scene is off screen, the tab is hidden, the visitor has paused it or
 * their system asks for less motion.
 */
export function runScene(root: HTMLElement, waves: WaveFieldName): RunningScene {
  const field = WAVE_FIELDS[waves];
  const lines = [...root.querySelectorAll<SVGPathElement>('[data-wave]')];
  const canvas = root.querySelector<HTMLCanvasElement>('[data-aurora]');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wide = window.matchMedia('(min-width: 48rem)');
  const cleanups: (() => void)[] = [];

  let aurora: Aurora | null = null;
  let auroraRefused = false;
  let trialFrames = 0;
  let slowFrames = 0;
  let paused = false;
  let visible = false;
  let stopped = false;
  let request = 0;
  let clock = 0;
  let last = 0;
  let frame = 0;
  let loops: Loop[] = [];
  let layers: { depth: number; x: (value: number) => unknown; y: (value: number) => unknown }[] = [];
  const pointer = { x: 0.7, y: 0.5, toX: 0.7, toY: 0.5, near: 0, toNear: 0 };

  const moving = () => !stopped && !paused && visible && !calm.matches && !document.hidden;
  const listen = <T extends EventTarget>(target: T, type: string, handler: (event: Event) => void) => {
    target.addEventListener(type, handler);
    cleanups.push(() => target.removeEventListener(type, handler));
  };

  const drawWaves = () => {
    const pull = pointer.near > 0.02
      ? { x: pointer.x * field.width, y: field.middle + (pointer.y * field.height - field.middle) * pointer.near }
      : null;
    lines.forEach((line, index) => line.setAttribute('d', wavePath(field, index, clock, pull)));
  };

  const dropAurora = () => {
    auroraRefused = true;
    root.removeAttribute('data-aurora-on');
    aurora?.dispose();
    aurora = null;
  };

  const startAurora = () => {
    if (!canvas || aurora || auroraRefused || stopped || calm.matches || !wide.matches) return;
    aurora = createAurora(canvas, GROUND);
    if (!aurora) {
      auroraRefused = true;
      return;
    }
    aurora.resize(root.clientWidth, root.clientHeight);
  };

  const step = (now: number) => {
    request = 0;
    if (!moving()) return;
    const elapsed = last ? now - last : 0;
    last = now;
    clock += Math.min(50, elapsed) / 1000;
    frame += 1;
    pointer.x += (pointer.toX - pointer.x) * 0.07;
    pointer.y += (pointer.toY - pointer.y) * 0.07;
    pointer.near += (pointer.toNear - pointer.near) * 0.05;

    if (aurora?.ready()) {
      aurora.draw({ time: clock, x: pointer.x, y: pointer.y, near: pointer.near });
      root.setAttribute('data-aurora-on', '');
      if (trialFrames < TRIAL_FRAMES) {
        trialFrames += 1;
        if (elapsed > SLOW_FRAME_MS) slowFrames += 1;
        if (trialFrames === TRIAL_FRAMES && slowFrames > TRIAL_FRAMES / 2) dropAurora();
      }
    }
    // The lines drift slowly enough that every second frame looks the same.
    if (frame % 2 === 0) drawWaves();
    request = requestAnimationFrame(step);
  };

  const update = () => {
    const run = moving();
    for (const loop of loops) {
      if (run) loop.play();
      else loop.pause();
    }
    if (run && !request) {
      last = 0;
      request = requestAnimationFrame(step);
    }
  };

  const startGsap = async () => {
    const { gsap } = await import('gsap');
    if (stopped || calm.matches || loops.length > 0) return;

    layers = [...root.querySelectorAll<HTMLElement>('[data-depth]')].map((layer) => ({
      depth: Number(layer.dataset.depth),
      x: gsap.quickTo(layer, 'x', { duration: 0.9, ease: 'power3' }),
      y: gsap.quickTo(layer, 'y', { duration: 0.9, ease: 'power3' }),
    }));

    loops = [...root.querySelectorAll<HTMLElement>('[data-float]')].map((icon, index) => gsap.to(icon, {
      y: index % 2 ? 10 : -12,
      rotation: index % 2 ? -3 : 4,
      duration: 3.2 + index * 0.5,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: -1,
      paused: true,
    }));

    // A heading further down rises once as it comes into view. One that is already on screen is left alone,
    // so text never disappears in front of a reader.
    const rising = root.querySelectorAll<HTMLElement>('[data-rise]');
    if (rising.length > 0 && root.getBoundingClientRect().top > window.innerHeight && !paused) {
      const rise = gsap.from(rising, { yPercent: 115, duration: 1.05, ease: 'power4.out', stagger: 0.12, paused: true });
      const seen = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        rise.play();
        seen.disconnect();
      });
      seen.observe(root);
      cleanups.push(() => {
        seen.disconnect();
        rise.progress(1).kill();
      });
    }
    update();
  };

  const follow = (event: Event) => {
    const { clientX, clientY, pointerType } = event as PointerEvent;
    if (pointerType === 'touch' || !moving()) return;
    const box = root.getBoundingClientRect();
    const x = (clientX - box.left) / box.width;
    const y = (clientY - box.top) / box.height;
    Object.assign(pointer, { toX: x, toY: y, toNear: 1 });
    for (const layer of layers) {
      layer.x((x - 0.5) * -2 * layer.depth);
      layer.y((y - 0.5) * -1.2 * layer.depth);
    }
  };
  const letGo = () => {
    pointer.toNear = 0;
    for (const layer of layers) {
      layer.x(0);
      layer.y(0);
    }
  };

  const begin = () => {
    if (calm.matches) {
      dropAurora();
      auroraRefused = false;
      update();
      return;
    }
    startAurora();
    void startGsap();
    update();
  };

  drawWaves();
  root.setAttribute('data-waves-drawn', '');

  const onScreen = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    update();
  });
  onScreen.observe(root);
  cleanups.push(() => onScreen.disconnect());

  const resized = new ResizeObserver(() => {
    if (aurora) aurora.resize(root.clientWidth, root.clientHeight);
  });
  resized.observe(root);
  cleanups.push(() => resized.disconnect());

  listen(root, 'pointermove', follow);
  listen(root, 'pointerleave', letGo);
  listen(document, 'visibilitychange', update);
  listen(calm, 'change', begin);
  listen(wide, 'change', startAurora);
  if (canvas) listen(canvas, 'webglcontextlost', dropAurora);
  begin();

  return {
    setPaused(next) {
      paused = next;
      update();
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(request);
      for (const cleanup of cleanups) cleanup();
      for (const loop of loops) loop.kill();
      aurora?.dispose();
      aurora = null;
    },
  };
}
