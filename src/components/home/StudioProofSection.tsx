import Image from 'next/image';
import Link from 'next/link';

import SectionHeader from '@/components/layout/SectionHeader';
import { Button } from '@/components/ui/button';
import { FOUNDER, HOME_INSTRUCTOR_PHOTOS } from '@/lib/content/founder';

const VIDEO_COUNT = FOUNDER.channelStats[1].value.replace('+', '');

/**
 * The instructor on the navy band (ADR 0021, 0028): a workshop, a panel talk and the studio, without a
 * caption on any photo. The channel's numbers and the rating stay in the hero, where they are first read.
 */
export default function StudioProofSection() {
  const [workshop, panel, studio] = HOME_INSTRUCTOR_PHOTOS;

  return (
    <section
      data-home-section="studio-proof"
      className="bg-navy py-16 text-navy-foreground sm:py-20 lg:py-24"
      aria-labelledby="studio-proof-title"
    >
      <div className="container grid items-center gap-6 sm:gap-9 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-15">
        <div className="grid grid-cols-2 gap-2 sm:gap-3.5">
          <div className="relative col-span-2 aspect-[16/10] overflow-hidden rounded-xl bg-navy-raised sm:rounded-2xl">
            <Image src={workshop.src} alt={workshop.alt} fill sizes="(min-width: 1024px) 680px, 100vw" className="object-cover object-[50%_45%]" />
          </div>
          {[panel, studio].map((photo) => (
            <div key={photo.src} className="relative aspect-[3/2] overflow-hidden rounded-xl bg-navy-raised sm:rounded-2xl">
              <Image src={photo.src} alt={photo.alt} fill sizes="(min-width: 1024px) 340px, 50vw" className="object-cover" />
            </div>
          ))}
        </div>

        <div className="flex min-w-0 flex-col items-start gap-7">
          <SectionHeader
            id="studio-proof-title"
            size="panel"
            tone="inverse"
            title="จารย์โอม สอนทั้งบนเวที ในห้องเรียน และในสตูดิโอ"
            description={`${FOUNDER.name} ผู้ก่อตั้ง MilerDev ทำคลิปสอนเขียนโปรแกรมเป็นภาษาไทยบน YouTube มาแล้วกว่า ${VIDEO_COUNT} คลิป แล้วนำความรู้นั้นมาจัดลำดับเป็นคอร์สที่เรียนต่อเนื่องได้`}
          />
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            <Button asChild size="hero" variant="inverse">
              <a href={FOUNDER.youtube} target="_blank" rel="noopener noreferrer">ช่อง YouTube</a>
            </Button>
            <Button asChild size="hero" variant="inverseOutline">
              <Link href="/about">รู้จัก MilerDev</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
