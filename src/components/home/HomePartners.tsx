import Image from 'next/image';

import { PARTNER_LOGOS } from '@/lib/content/founder';
import { cn } from '@/lib/utils';

/** The organisations MilerDev has worked with, docked under the hero (ADR 0021): two rows of four on every screen. */
export default function HomePartners() {
  return (
    <section
      data-home-section="partners"
      aria-labelledby="home-partners-title"
      className="bg-background pt-8 pb-11 sm:pt-12 sm:pb-19"
    >
      <div className="container flex flex-col items-center gap-4 sm:gap-6.5">
        <p id="home-partners-title" className="text-center font-medium text-muted-foreground">
          องค์กรและสถาบันที่เคยร่วมงานกับ MilerDev
        </p>
        <ul className="grid w-full grid-cols-4 items-center gap-x-3.5 gap-y-4.5 sm:gap-x-10 sm:gap-y-7.5">
          {PARTNER_LOGOS.map((logo) => (
            // The cell caps each logo's width, so neighbours never touch on the narrowest phones.
            <li key={logo.src} className="flex min-w-0 items-center justify-center">
              <Image
                src={logo.src}
                alt={logo.alt}
                width={logo.width}
                height={logo.height}
                sizes="(min-width: 640px) 180px, 80px"
                className={cn(
                  'h-auto w-auto max-w-full object-contain grayscale transition-[filter,opacity] duration-200 hover:opacity-100 hover:grayscale-0 motion-reduce:transition-none',
                  logo.orientation === 'crest' ? 'max-h-11 sm:max-h-15.5' : 'max-h-6.5 sm:max-h-10.5 sm:max-w-[min(100%,10.5rem)]',
                  'boostContrast' in logo && logo.boostContrast
                    ? 'opacity-85 contrast-150 brightness-[0.62] hover:brightness-100 hover:contrast-100'
                    : 'opacity-80 contrast-115 hover:contrast-100',
                )}
              />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
