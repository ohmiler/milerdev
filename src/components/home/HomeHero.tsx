import type { CSSProperties, ReactNode } from 'react';
import { Montserrat } from 'next/font/google';
import Image from 'next/image';

import { YouTubeIcon } from '@/components/content/SocialIcons';
import MotionScene from '@/components/home/scene/MotionScene';
import { HOME_HERO_PHOTO } from '@/lib/content/founder';
import { cn } from '@/lib/utils';

// The banner's face, for the slogan alone. It has no Thai, so nothing else may use it.
const slogan = Montserrat({ subsets: ['latin'], weight: ['700'], display: 'swap' });

// The tools the courses teach with, placed around the portrait as on the brand banner. Positions and sizes are
// shares of the portrait's box, so they keep their places at every width. Two step aside where the slogan or the
// fade needs the room.
const TOOL_ICONS = [
  { src: '/images/home/tools/claude.svg', left: '-15%', top: '9.7%', width: '23%', depth: 16 },
  { src: '/images/home/tools/claude-code.svg', left: '-8%', top: '33%', width: '13.5%', depth: 26, className: 'md:hidden xl:block' },
  { src: '/images/home/tools/chatgpt.svg', left: '-16%', top: '53.4%', width: '19%', depth: 12, className: 'hidden md:block' },
  { src: '/images/home/tools/gemini.svg', left: '82%', top: '17%', width: '17%', depth: 22 },
] as const;

const delay = (ms: number) => ({ '--scene-delay': `${ms}ms` }) as CSSProperties;

/** A line of the slogan that rises from behind its own edge. */
function SloganLine({ order, children }: { order: number; children: ReactNode }) {
  return (
    <span className="-mb-[0.2em] block overflow-hidden pr-[0.06em] pb-[0.2em]">
      <span className="scene-line block" style={delay(100 + order * 120)}>{children}</span>
    </span>
  );
}

/**
 * The first screen of Home (ADR 0031): the brand banner brought to life, with the founder beside the slogan from
 * `md` up and above it on a phone. `children` are the actions and the channel's numbers.
 */
export default function HomeHero({ children }: { children: ReactNode }) {
  return (
    <section data-home-section="hero" aria-labelledby="home-hero-title">
      <MotionScene
        waves="hero"
        aurora
        backdropClassName="bottom-auto h-82.5 md:bottom-0 md:h-auto"
        pauseClassName="top-68 bottom-auto md:top-auto md:bottom-5"
      >
        <div
          data-depth="8"
          className="absolute top-3.5 left-[calc(50%-min(37.5vw,9.125rem))] w-[min(75vw,18.25rem)] md:top-6 md:right-2 md:left-auto md:w-80 lg:right-6 lg:w-100 xl:right-auto xl:left-[calc(50%+12.875rem)] xl:w-112.5"
        >
          {TOOL_ICONS.map((icon, index) => (
            <div
              key={icon.src}
              data-depth={icon.depth}
              className={cn('absolute', 'className' in icon && icon.className)}
              style={{ left: icon.left, top: icon.top, width: icon.width }}
            >
              <div className="scene-icon" style={delay(750 + index * 90)}>
                <Image data-float src={icon.src} alt="" width={96} height={96} unoptimized className="h-auto w-full" />
              </div>
            </div>
          ))}
          <div className="scene-person relative">
            <Image
              src={HOME_HERO_PHOTO.src}
              alt={HOME_HERO_PHOTO.alt}
              width={HOME_HERO_PHOTO.width}
              height={HOME_HERO_PHOTO.height}
              preload
              fetchPriority="high"
              sizes="(min-width: 1280px) 450px, (min-width: 1024px) 400px, (min-width: 768px) 320px, min(75vw, 292px)"
              className="h-auto w-full"
            />
          </div>
        </div>
        {/* On a phone the portrait sinks into the black that the text stands on. */}
        <div aria-hidden="true" className="absolute inset-x-0 top-50 h-150 bg-linear-to-b from-transparent to-navy to-[8rem] md:hidden" />

        <div className="container relative flex flex-col items-start pt-83 pb-10 md:min-h-132 md:justify-center md:py-12 lg:min-h-155 xl:min-h-170">
          <p className="scene-text mb-2 flex items-center gap-2.5 font-medium md:mb-3.5 xl:text-lead" style={delay(550)}>
            <span className="scene-youtube [&_svg]:size-6"><YouTubeIcon /></span>
            เรียนรู้เทคโนโลยี &amp; AI กับจารย์โอม
          </p>
          <h1 id="home-hero-title" lang="en" className={cn(slogan.className, 'text-hero font-bold tracking-[-0.03em]')}>
            <SloganLine order={0}>Build</SloganLine>{' '}
            <SloganLine order={1}><span className="scene-gradient-text">Beyond</span> Code.</SloganLine>
          </h1>
          <p
            className="scene-text mt-3.5 max-w-xl text-lead text-pretty md:mt-5 md:max-w-88 md:text-xl md:leading-9 lg:max-w-110 xl:mt-6 xl:max-w-2xl xl:text-2xl xl:leading-10"
            style={delay(640)}
          >
            {/* Thai has no spaces between words, so each phrase is kept whole and the line breaks between them. */}
            <span className="inline-block">เรียนรู้เทคโนโลยี</span>{' '}
            <span className="inline-block">สร้างซอฟต์แวร์</span>{' '}
            <span className="inline-block">และต่อยอดสู่ธุรกิจในยุค AI</span>
          </p>
          <div className="scene-text w-full" style={delay(730)}>{children}</div>
        </div>
      </MotionScene>
    </section>
  );
}
