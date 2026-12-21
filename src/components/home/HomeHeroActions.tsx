'use client';

import Link from 'next/link';
import { ArrowRight, PlayCircle, Star } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { FOUNDER } from '@/lib/content/founder';
import { useHomeContinueLearning } from './HomeContinueLearningSlot';

/** The hero's buttons. Home's mobile price bar stays away while they are on screen. */
export const HOME_HERO_ACTIONS_ID = 'home-hero-actions';

/**
 * The hero's actions on the white hero (ADR 0021). A visitor gets the catalogue, the starting course's
 * first free lesson, and the channel's numbers followed by the verified rating; a learner with a course in
 * progress already has "เรียนต่อ" in the bar above, so the hero steps back to one outlined link. Without a
 * free lesson to open, Home offers none.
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
      <div id={HOME_HERO_ACTIONS_ID} className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Button asChild size="hero" variant={usePrimaryCatalogCta ? 'hero' : 'heroOutline'}>
          <Link href="/courses">
            {onSale ? 'ดูคอร์สลดราคา' : 'ดูคอร์สทั้งหมด'}
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Link>
        </Button>
        {forVisitor && freeLessonHref ? (
          <Button asChild size="hero" variant="heroOutline">
            <Link href={freeLessonHref}>
              <PlayCircle data-icon="inline-start" aria-hidden="true" />
              ดูบทเรียนแรกฟรี
            </Link>
          </Button>
        ) : null}
      </div>

      {forVisitor ? (
        <dl className={`mt-1 grid w-full gap-3 border-t pt-5 sm:gap-6 sm:pt-6 ${stats.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {stats.map((stat) => (
            <div key={stat.label} className="flex min-w-0 flex-col-reverse gap-0.5">
              <dt className="text-caption text-muted-foreground sm:text-sm">{stat.label}</dt>
              <dd className="flex items-center gap-1.5 font-heading text-xl leading-tight font-bold tabular-nums sm:text-3xl">
                {stat.value}
                {stat.rated ? (
                  <Star className="size-4 fill-current text-[var(--color-warning-strong)] sm:size-5" aria-hidden="true" />
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}
