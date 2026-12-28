'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';

import { cn } from '@/lib/utils';
import { setMotionPaused, useMotionPaused } from './motion-paused';
import type { RunningScene } from './run-scene';
import { WAVE_FIELDS, type WaveFieldName } from './wave-path';
import './scene.css';

/**
 * A black band with moving light behind its content (ADR 0031). The server sends it finished and still: lights,
 * text and pictures. The script that moves it loads after the page, and a visitor can stop it at any time with
 * the button in the corner.
 */
export default function MotionScene({
  waves,
  aurora = false,
  className,
  backdropClassName,
  pauseClassName,
  children,
}: {
  waves: WaveFieldName;
  /** Draws the aurora with WebGL over the drifting lights, from the `md` width up. */
  aurora?: boolean;
  className?: string;
  backdropClassName?: string;
  pauseClassName?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<RunningScene | null>(null);
  const paused = useMotionPaused();
  const pausedNow = useRef(paused);
  const strokeId = useId();
  const field = WAVE_FIELDS[waves];

  useEffect(() => {
    let left = false;
    void import('./run-scene').then(({ runScene }) => {
      if (left || !root.current) return;
      scene.current = runScene(root.current, waves);
      scene.current.setPaused(pausedNow.current);
    });
    return () => {
      left = true;
      scene.current?.stop();
      scene.current = null;
    };
  }, [waves]);

  useEffect(() => {
    pausedNow.current = paused;
    scene.current?.setPaused(paused);
  }, [paused]);

  const label = paused ? 'เล่นภาพเคลื่อนไหว' : 'หยุดภาพเคลื่อนไหว';

  return (
    <div
      ref={root}
      data-scene={waves}
      data-paused={paused ? '' : undefined}
      className={cn('motion-scene relative overflow-hidden bg-navy text-navy-foreground', className)}
    >
      <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 overflow-hidden', backdropClassName)}>
        <div className="scene-lights absolute inset-0"><i /><i /><i /><i /></div>
        {aurora ? <canvas data-aurora className="absolute inset-0 hidden size-full md:block" /> : null}
        {aurora ? <div className="scene-shade absolute inset-0 hidden md:block" /> : null}
        <div data-depth="10" className="scene-waves-layer absolute -inset-5">
          <svg viewBox={`0 0 ${field.width} ${field.height}`} preserveAspectRatio="xMaxYMid slice" fill="none" className="scene-waves size-full">
            <defs>
              <linearGradient id={strokeId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={field.width} y2="0">
                <stop offset="0" /><stop offset="0.4" /><stop offset="0.66" /><stop offset="1" />
              </linearGradient>
            </defs>
            {Array.from({ length: field.lines }, (_, line) => (
              <path key={line} data-wave="" stroke={`url(#${strokeId})`} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
        </div>
      </div>
      {children}
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => setMotionPaused(!paused)}
        className={cn(
          'scene-pause absolute right-4 bottom-4 flex size-11 items-center justify-center rounded-full border border-navy-foreground/45 bg-navy/60 text-navy-foreground transition-colors outline-none hover:bg-navy-foreground/15 focus-visible:ring-2 focus-visible:ring-link-inverse focus-visible:ring-offset-2 focus-visible:ring-offset-navy motion-reduce:hidden lg:right-6 lg:bottom-5',
          pauseClassName,
        )}
      >
        {paused ? <Play className="size-4 fill-current" aria-hidden="true" /> : <Pause className="size-4 fill-current" aria-hidden="true" />}
      </button>
    </div>
  );
}
