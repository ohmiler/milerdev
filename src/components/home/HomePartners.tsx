import Image from 'next/image';

import { PARTNER_LOGOS } from '@/lib/content/founder';
import { cn } from '@/lib/utils';

/** The organisations MilerDev has worked with, docked under the hero (ADR 0021): two rows of four. */
export default function HomePartners() {
  return (
    <section
      data-home-section="partners"
      aria-labelledby="home-partners-title"
      className="border-b bg-background py-10 sm:py-12"
    >
      <div className="container flex flex-col items-center gap-6">
        <p id="home-partners-title" className="text-center text-sm font-medium text-muted-foreground">
          องค์กรและสถาบันที่เคยร่วมงานกับ MilerDev
        </p>
        <ul className="grid w-full grid-cols-2 items-center gap-x-6 gap-y-6 sm:grid-cols-4 sm:gap-x-10 sm:gap-y-8">
          {PARTNER_LOGOS.map((logo) => (
            <li key={logo.src} className="flex h-14 items-center justify-center px-3 sm:h-16">
              <Image
                src={logo.src}
                alt={logo.alt}
                width={logo.width}
                height={logo.height}
                sizes="(min-width: 640px) 180px, 140px"
                className={cn(
                  'h-auto w-auto object-contain grayscale transition-[filter,opacity] duration-200 hover:opacity-100 hover:grayscale-0 motion-reduce:transition-none',
                  logo.orientation === 'crest'
                    ? 'max-h-11 max-w-[7.5rem] sm:max-h-12 sm:max-w-[8rem]'
                    : 'max-h-8 max-w-[10rem] sm:max-h-9 sm:max-w-[11rem]',
                  'boostContrast' in logo && logo.boostContrast
                    ? 'opacity-85 contrast-125 brightness-75 hover:brightness-100 hover:contrast-100'
                    : 'opacity-75',
                )}
              />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
