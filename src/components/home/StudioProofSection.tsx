import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { YouTubeIcon } from '@/components/content/SocialIcons';
import SectionHeader from '@/components/layout/SectionHeader';
import { Button } from '@/components/ui/button';
import { FOUNDER, HOME_INSTRUCTOR_PHOTOS } from '@/lib/content/founder';
import { cn } from '@/lib/utils';

const VIDEO_COUNT = FOUNDER.channelStats[1].value.replace('+', '');

/**
 * The instructor on the navy band (ADR 0021): a talk, a workshop and the studio, the channel's numbers
 * and the verified rating, without a caption on any photo.
 */
export default function StudioProofSection({
  rating = null,
}: {
  rating?: { averageRating: number; reviewCount: number } | null;
}) {
  const [stage, workshop, studio] = HOME_INSTRUCTOR_PHOTOS;
  const stats = [
    ...FOUNDER.channelStats.map((stat) => ({ value: stat.value, label: stat.label })),
    ...(rating ? [{ value: rating.averageRating.toFixed(1), label: `จาก ${rating.reviewCount} รีวิวที่ยืนยันแล้ว` }] : []),
  ];

  return (
    <section
      data-home-section="studio-proof"
      className="bg-navy py-16 text-navy-foreground sm:py-20 lg:py-24"
      aria-labelledby="studio-proof-title"
    >
      <div className="container grid items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16">
        <div className="grid grid-cols-2 gap-3">
          <div className="relative col-span-2 h-56 overflow-hidden rounded-2xl bg-navy-raised sm:h-72">
            <Image src={stage.src} alt={stage.alt} fill sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" />
          </div>
          <div className="relative h-36 overflow-hidden rounded-2xl bg-navy-raised sm:h-52">
            <Image src={workshop.src} alt={workshop.alt} fill sizes="(min-width: 1024px) 280px, 50vw" className="object-cover" />
          </div>
          <div className="relative h-36 overflow-hidden rounded-2xl bg-navy-raised sm:h-52">
            <Image src={studio.src} alt={studio.alt} fill sizes="(min-width: 1024px) 280px, 50vw" className="object-cover" />
          </div>
        </div>

        <div className="flex min-w-0 flex-col items-start gap-7">
          <SectionHeader
            id="studio-proof-title"
            tone="inverse"
            eyebrow="ผู้สอน"
            title="จารย์โอม สอนทั้งบนเวที ในห้องเรียน และในสตูดิโอของตัวเอง"
            description={`${FOUNDER.name} ผู้ก่อตั้ง MilerDev ทำคลิปสอนเขียนโปรแกรมเป็นภาษาไทยบน YouTube มาแล้วกว่า ${VIDEO_COUNT} คลิป แล้วนำความรู้นั้นมาจัดลำดับเป็นคอร์สที่เรียนต่อเนื่องได้`}
          />
          <dl className={cn('grid w-full gap-4 border-y border-navy-border py-6', stats.length === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2')}>
            {stats.map((stat, index) => (
              <div
                key={stat.label}
                className={cn('flex min-w-0 flex-col-reverse gap-1', stats.length === 3 && index === 2 && 'col-span-2 sm:col-span-1')}
              >
                <dt className="text-caption text-navy-muted-foreground">{stat.label}</dt>
                <dd className="font-heading text-2xl font-bold leading-tight tabular-nums sm:text-3xl">{stat.value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" variant="inverseOutline">
              <a href={FOUNDER.youtube} target="_blank" rel="noopener noreferrer"><YouTubeIcon />ช่อง YouTube</a>
            </Button>
            <Button asChild size="lg" variant="inverseOutline">
              <Link href="/about">
                รู้จัก MilerDev
                <ArrowRight data-icon="inline-end" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
