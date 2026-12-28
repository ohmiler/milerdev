import { Fragment } from 'react';
import Link from 'next/link';

import HomeCourseCover from '@/components/home/HomeCourseCover';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { cn } from '@/lib/utils';

/** Up to this many bundled courses that Home shows no card for are named in the offer. */
const MAX_NAMED_EXTRAS = 2;

/**
 * A bundle at the end of the learning path (ADR 0021, 0028), on black, priced against buying its courses
 * separately today and at their regular prices. `covers` maps a course slug to its uploaded cover, from the
 * courses Home already read; `coversEveryCourse` says whether it holds every published course;
 * `shownSlugs` are the courses that already have a card above, so the offer names only the others.
 */
export default function HomeBundleOffer({
  bundle,
  covers,
  coversEveryCourse,
  shownSlugs,
}: {
  bundle: PublishedBundle;
  covers: ReadonlyMap<string, string | null>;
  coversEveryCourse: boolean;
  shownSlugs: ReadonlySet<string>;
}) {
  const { decisionFacts } = bundle;
  const { price, evidence } = decisionFacts;
  const showRegular = price.separateRegular > price.separateCurrent;
  const tiles = decisionFacts.courses.slice(0, 4);
  const extras = decisionFacts.courses.filter((course) => !shownSlugs.has(course.slug)).map((course) => course.title);
  const facts = [
    `${evidence.totalLessons} บทเรียน`,
    extras.length > 0 && extras.length <= MAX_NAMED_EXTRAS ? `รวมคอร์ส ${extras.join(' และ ')}` : null,
    'จ่ายครั้งเดียว',
  ].filter((fact): fact is string => fact !== null);

  return (
    <Card
      role="group"
      aria-labelledby="home-bundle-title"
      className="grid gap-0 rounded-3xl border-0 bg-navy py-0 text-base text-navy-foreground shadow-none [background-image:radial-gradient(ellipse_at_bottom_left,color-mix(in_srgb,var(--brand-cyan)_30%,transparent),transparent_60%)] lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] xl:grid-cols-[minmax(0,1fr)_32.5rem]"
    >
      <div className="flex flex-col items-start justify-center px-5 py-6.5 md:px-8 lg:py-9 xl:pl-11">
        <h3 id="home-bundle-title" className="text-2xl leading-snug font-bold text-balance md:text-3xl">
          {coversEveryCourse ? `ครบทั้ง ${evidence.courseCount} คอร์สในราคาเดียว` : `${evidence.courseCount} คอร์สในราคาเดียว`}
        </h3>
        <p className="mt-1 text-navy-muted-foreground tabular-nums">
          {facts.map((fact, index) => (
            <Fragment key={fact}>{index > 0 ? ' ' : null}<span className="inline-block">{fact}</span></Fragment>
          ))}
        </p>
        <div
          role="group"
          aria-label={`ราคาชุดคอร์ส ${price.bundleFormatted} ซื้อแยกวันนี้ ${price.separateCurrentFormatted}`}
          className="mt-3 flex flex-wrap items-baseline gap-x-3 tabular-nums"
        >
          <strong className="font-heading text-4xl leading-snug font-bold md:text-5xl md:leading-snug">{price.bundleFormatted}</strong>
          {showRegular ? <span className="text-navy-muted-foreground">ปกติ <s>{price.separateRegularFormatted}</s></span> : null}
          <span className="text-navy-muted-foreground">ซื้อแยกวันนี้ {price.separateCurrentFormatted}</span>
        </div>
        <Button asChild size="hero" variant="brand" className="mt-4 w-full md:w-auto">
          <Link href={decisionFacts.actions.discovery.href}>ดูชุดคอร์สนี้</Link>
        </Button>
      </div>

      <div
        className={cn(
          'grid content-center gap-2 px-5 pb-5 md:gap-3 md:px-8 md:pb-8 lg:p-6 lg:pl-0',
          tiles.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
        )}
        aria-hidden="true"
      >
        {tiles.map((course, index) => (
          <div
            key={course.id}
            className={cn(
              // The covers' own shape: a fixed height would cut the course's name off a wide tile.
              'relative aspect-video overflow-hidden rounded-xl bg-navy-raised',
              tiles.length === 3 && index === 0 && 'col-span-2',
            )}
          >
            <HomeCourseCover
              title={course.title}
              slug={course.slug}
              thumbnailUrl={covers.get(course.slug) ?? null}
              compact
              sizes="(min-width: 1024px) 16rem, 45vw"
            />
          </div>
        ))}
      </div>
    </Card>
  );
}
