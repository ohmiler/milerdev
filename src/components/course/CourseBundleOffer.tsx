import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { cn } from '@/lib/utils';

/**
 * The bundle that holds a course, on that course's page (ADR 0022), on navy, priced against buying its courses
 * separately today and at their regular prices. `covers` maps a course slug to its cover, from the courses
 * the page already read; `coversEveryCourse` says whether it holds every published course.
 */
export default function CourseBundleOffer({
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
  const shownCourses = decisionFacts.courses.slice(0, 4);

  return (
    <Card
      role="group"
      aria-labelledby="course-bundle-title"
      className="grid gap-0 border-0 bg-navy py-0 text-navy-foreground shadow-[var(--academy-shadow-card)] [background-image:radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_16%,transparent),transparent_58%)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]"
    >
      <div className="flex flex-col items-start gap-4 p-7 sm:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="bg-background/10 text-link-inverse">
            {coversEveryCourse ? 'ครบทุกคอร์สในราคาเดียว' : `${evidence.courseCount} คอร์สในราคาเดียว`}
          </Badge>
          {price.comparison.kind === 'savings' ? <Badge variant="discount">{price.comparison.label}</Badge> : null}
        </div>
        <h3 id="course-bundle-title" className="text-h3 font-semibold text-balance">{bundle.title}</h3>
        <p className="text-navy-muted-foreground">
          {decisionFacts.courses.map((course) => course.title).join(' · ')}
        </p>
        <p className="text-sm text-navy-muted-foreground tabular-nums">
          {evidence.courseCount} คอร์ส {evidence.totalLessons} บทเรียน · ชำระครั้งเดียว เรียนได้ตลอดชีพ
        </p>
        <div role="group" aria-label={`ราคาชุดคอร์ส ${price.bundleFormatted} ซื้อแยกวันนี้ ${price.separateCurrentFormatted}`}>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
            <strong className="font-heading text-4xl font-bold">{price.bundleFormatted}</strong>
            <span className="text-navy-muted-foreground">
              {showRegular ? <>ราคาปกติ <s>{price.separateRegularFormatted}</s> · </> : null}
              ซื้อแยกวันนี้ {price.separateCurrentFormatted}
            </span>
          </div>
        </div>
        <Button asChild size="lg" variant="brand" className="mt-2">
          <Link href={decisionFacts.actions.discovery.href}>
            ดูชุดคอร์สนี้
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Link>
        </Button>
      </div>

      <div
        className={cn(
          'grid content-center gap-3 border-t border-navy-border bg-navy-raised/80 p-5 sm:p-7 lg:border-t-0 lg:border-l',
          shownCourses.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
        )}
        aria-hidden="true"
      >
        {shownCourses.map((course, index) => {
          const cover = resolveCoverImage(covers.get(course.slug) ?? null);
          const spanLead = shownCourses.length === 3 && index === 0;
          return (
            <div
              key={course.id}
              className={cn(
                'relative overflow-hidden rounded-xl bg-navy ring-1 ring-navy-border',
                spanLead ? 'col-span-2 aspect-[21/9]' : 'aspect-[16/9]',
              )}
            >
              <CourseCoverImage
                cover={cover}
                fallback={<CourseArtwork title={course.title} slug={course.slug} compact />}
                alt=""
                width={320}
                height={180}
                sizes={spanLead ? '(min-width: 768px) 38vw, 90vw' : '(min-width: 768px) 20vw, 45vw'}
                className="size-full object-cover"
              />
            </div>
          );
        })}
      </div>
    </Card>
  );
}
