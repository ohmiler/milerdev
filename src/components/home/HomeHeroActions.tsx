'use client';

import Link from 'next/link';
import { PlayCircle, Star } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { FOUNDER } from '@/lib/content/founder';
import { useHomeContinueLearning } from './HomeContinueLearningSlot';

/** The hero's buttons. Home's mobile price bar stays away while they are on screen. */
export const HOME_HERO_ACTIONS_ID = 'home-hero-actions';

/** The outlined button needs a firmer edge and ground here: light moves behind it. */
const ON_LIGHT_SHOW = 'border-navy-foreground/45 bg-navy/60';

/**
 * The hero's actions on black (ADR 0021, 0031). A visitor gets the catalogue, a real free lesson,
 * and the channel's numbers followed by the verified rating; a learner with a course in progress already has
 * "เรียนต่อ" in the bar above, so the hero steps back to one outlined link. Without a free lesson to open,
 * Home offers none.
 */
export default function HomeHeroActions({
  forVisitor,
  freeLessonHref,
  onSale = false,
  rating = null,
}: {
  forVisitor: boolean;
  freeLessonHref: string | null;
  /** While a promotion runs, the catalogue link says the courses are on sale. */
  onSale?: boolean;
  /** The average and count of every verified review, shown after the channel's numbers. */
  rating?: { averageRating: number; reviewCount: number } | null;
}) {
  const hasContinueLearning = useHomeContinueLearning();
  const usePrimaryCatalogCta = forVisitor && !hasContinueLearning;
  const stats = [
    ...FOUNDER.channelStats.map((stat) => ({ value: stat.value, label: stat.label, rated: false })),
    ...(rating
      ? [{ value: rating.averageRating.toFixed(1), label: `จาก ${rating.reviewCount} รีวิวที่ยืนยันแล้ว`, rated: true }]
      : []),
  ];

  return (
    <>
      <div id={HOME_HERO_ACTIONS_ID} className="mt-4.5 flex w-full flex-col gap-3 md:mt-7 md:flex-row md:flex-wrap">
        <Button asChild size="hero" variant={usePrimaryCatalogCta ? 'brand' : 'inverseOutline'} className={usePrimaryCatalogCta ? undefined : ON_LIGHT_SHOW}>
          <Link href="/courses">{onSale ? 'ดูคอร์สลดราคา' : 'ดูคอร์สทั้งหมด'}</Link>
        </Button>
        {forVisitor && freeLessonHref ? (
          <Button asChild size="hero" variant="inverseOutline" className={ON_LIGHT_SHOW}>
            <Link href={freeLessonHref}>
              <PlayCircle data-icon="inline-start" aria-hidden="true" />
              ดูบทเรียนจริงฟรี
            </Link>
          </Button>
        ) : null}
      </div>

      {forVisitor ? (
        <dl className="mt-5.5 flex w-full justify-between gap-x-2.5 md:mt-9 md:justify-start md:gap-x-4 lg:gap-x-7 xl:gap-x-13">
          {stats.map((stat) => (
            <div key={stat.label} className="flex min-w-0 flex-col-reverse justify-end">
              <dt className="text-sm text-navy-muted-foreground lg:text-base">{stat.label}</dt>
              <dd className="flex items-center gap-1.5 font-heading text-xl leading-snug font-bold tabular-nums min-[360px]:text-2xl xl:text-3xl">
                {stat.value}
                {stat.rated ? (
                  <Star className="size-4.5 fill-current text-star xl:size-5.5" aria-hidden="true" />
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}
