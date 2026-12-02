import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { resolveCoverImage } from '@/lib/courses/cover-image';

/**
 * A bundle at the end of the learning path (ADR 0021), on navy, priced against buying its courses
 * separately today and at their regular prices. `covers` maps a course slug to its cover, from the courses
 * Home already read; `coversEveryCourse` says whether it holds every published course.
 */
export default function HomeBundleOffer({
  bundle,
  covers,
  coversEveryCourse,
}: {
  bundle: PublishedBundle;
  covers: ReadonlyMap<string, string | null>;
  coversEveryCourse: boolean;
}) {
  const { decisionFacts } = bundle;
  const { price, evidence } = decisionFacts;
  const showRegular = price.separateRegular > price.separateCurrent;

  return (
    <Card
      role="group"
      aria-labelledby="home-bundle-title"
      className="grid gap-0 border-0 bg-navy py-0 text-background shadow-none md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]"
    >
      <div className="flex flex-col items-start gap-4 p-7 sm:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="bg-background/10 text-link-inverse">
            {coversEveryCourse ? 'ครบทุกคอร์สในราคาเดียว' : `${evidence.courseCount} คอร์สในราคาเดียว`}
          </Badge>
          {price.comparison.kind === 'savings' ? <Badge variant="discount">{price.comparison.label}</Badge> : null}
        </div>
        <h3 id="home-bundle-title" className="text-h3 font-bold text-balance">{bundle.title}</h3>
        <p className="text-background/75">
          {decisionFacts.courses.map((course) => course.title).join(' · ')}
        </p>
        <p className="text-sm text-background/75">
          {evidence.courseCount} คอร์ส {evidence.totalLessons} บทเรียน · ชำระครั้งเดียว เรียนได้ตลอดชีพ
        </p>
        <div role="group" aria-label={`ราคาชุดคอร์ส ${price.bundleFormatted} ซื้อแยกวันนี้ ${price.separateCurrentFormatted}`}>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
            <strong className="font-heading text-4xl font-bold">{price.bundleFormatted}</strong>
            <span className="text-background/70">
              {showRegular ? <>ราคาปกติ <s>{price.separateRegularFormatted}</s> · </> : null}
              ซื้อแยกวันนี้ {price.separateCurrentFormatted}
            </span>
          </div>
        </div>
        <Button asChild size="lg" variant="hero" className="mt-2">
          <Link href={decisionFacts.actions.discovery.href}>
            ดูชุดคอร์สนี้
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-2 content-center gap-3 bg-navy-raised p-5 sm:p-7" aria-hidden="true">
        {decisionFacts.courses.slice(0, 4).map((course) => {
          const cover = resolveCoverImage(covers.get(course.slug) ?? null);
          return (
            <div key={course.id} className="relative aspect-[16/9] overflow-hidden rounded-xl bg-navy">
              {cover
                ? <CourseCoverImage cover={cover} alt="" width={320} height={180} sizes="(min-width: 768px) 20vw, 45vw" className="size-full object-cover" />
                : <CourseArtwork title={course.title} slug={course.slug} compact />}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
