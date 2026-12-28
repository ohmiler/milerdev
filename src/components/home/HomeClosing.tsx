import Link from 'next/link';
import { PlayCircle } from 'lucide-react';

import MotionScene from '@/components/home/scene/MotionScene';
import SectionHeader from '@/components/layout/SectionHeader';
import { Button } from '@/components/ui/button';

/** The last word of Home (ADR 0031): the hero's light again, on the way into the black footer. */
export default function HomeClosing({
  bundlePriceFormatted,
  freeLessonHref,
  onSale,
}: {
  /** The price of the bundle Home offers, when there is one. */
  bundlePriceFormatted: string | null;
  freeLessonHref: string | null;
  onSale: boolean;
}) {
  return (
    <section data-home-section="closing" aria-labelledby="home-final-cta-title">
      <MotionScene waves="closing">
        <div className="container relative flex flex-col items-start gap-7 pt-18 pb-28 sm:pt-22 lg:pt-26 lg:pb-37">
          <SectionHeader
            id="home-final-cta-title"
            size="closing"
            tone="inverse"
            title={(
              // Room above and below the line, so the rising text's edge never cuts a Thai tone mark.
              <span className="-my-[0.3em] block overflow-hidden py-[0.3em]">
                <span data-rise className="block">เริ่มจากบทแรกวันนี้</span>
              </span>
            )}
            description={bundlePriceFormatted
              ? `ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรก หรือเรียนครบทั้งเส้นทางในราคา ${bundlePriceFormatted}`
              : 'ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรกที่ใช่'}
          />
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            <Button asChild size="hero" variant="brand">
              <Link href="/courses">{onSale ? 'ดูคอร์สลดราคา' : 'ดูคอร์สทั้งหมด'}</Link>
            </Button>
            {freeLessonHref ? (
              <Button asChild size="hero" variant="inverseOutline" className="border-navy-foreground/45 bg-navy/60">
                <Link href={freeLessonHref}>
                  <PlayCircle data-icon="inline-start" aria-hidden="true" />
                  ดูบทเรียนแรกฟรี
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </MotionScene>
    </section>
  );
}
