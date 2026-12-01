import Image from 'next/image';

import { Card } from '@/components/ui/card';
import { PARTNER_LOGOS } from '@/lib/content/founder';

/** The organisations MilerDev has worked with, docked under the hero (ADR 0021): two rows of four. */
export default function HomePartners() {
  return (
    <section
      data-home-section="partners"
      aria-labelledby="home-partners-title"
      className="border-b bg-background py-12 sm:py-14"
    >
      <div className="container flex flex-col items-center gap-7">
        <p id="home-partners-title" className="text-center font-heading text-lg font-semibold text-muted-foreground">
          องค์กรและสถาบันที่เคยร่วมงานกับ MilerDev
        </p>
        <ul className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-5">
          {PARTNER_LOGOS.map((logo) => (
            <li key={logo.src}>
              <Card size="sm" className="h-24 items-center justify-center px-5 py-4 sm:h-28">
                <Image
                  src={logo.src}
                  alt={logo.alt}
                  width={logo.width}
                  height={logo.height}
                  sizes="(min-width: 640px) 220px, 150px"
                  className="h-auto max-h-14 w-auto max-w-full object-contain sm:max-h-[4.5rem]"
                />
              </Card>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
