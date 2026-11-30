import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { formatCourseDuration } from '@/lib/courses/duration';

/**
 * A bundle on Home, priced against buying its courses separately today and at their regular prices.
 * `covers` maps a course slug to its cover, from the courses Home already read.
 */
export default function HomeBundleOffer({
  bundle,
  covers,
}: {
  bundle: PublishedBundle;
  covers: ReadonlyMap<string, string | null>;
}) {
  const { decisionFacts } = bundle;
  const { price, evidence } = decisionFacts;
  const duration = formatCourseDuration(evidence.knownDurationSeconds);
  const showRegular = price.separateRegular > price.separateCurrent;

  return (
    <Card
      role="group"
      aria-labelledby="home-bundle-title"
      className="grid gap-0 py-0 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]"
    >
      <div className="grid grid-cols-2 gap-2 bg-navy p-3" aria-hidden="true">
        {decisionFacts.courses.slice(0, 4).map((course) => {
          const cover = resolveCoverImage(covers.get(course.slug) ?? null);
          return (
            <div key={course.id} className="relative aspect-[16/9] overflow-hidden rounded-xl bg-navy-raised">
              {cover
                ? <CourseCoverImage cover={cover} alt="" width={320} height={180} sizes="(min-width: 768px) 22vw, 45vw" className="size-full object-cover" />
                : <CourseArtwork title={course.title} slug={course.slug} compact />}
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-5 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>ชุดคอร์ส · {evidence.courseCount} คอร์ส</Badge>
          {price.comparison.kind === 'savings' ? <Badge variant="discount">{price.comparison.label}</Badge> : null}
        </div>
        <div>
          <h3 id="home-bundle-title" className="text-h3 font-semibold text-balance">{bundle.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {[`${evidence.totalLessons} บทเรียน`, duration].filter(Boolean).join(' · ')} · ชำระครั้งเดียว เรียนได้ตลอดชีพ
          </p>
        </div>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {decisionFacts.courses.map((course) => (
            <li key={course.id} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-link" aria-hidden="true" />
              {course.title}
            </li>
          ))}
        </ul>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-4 border-t pt-5">
          <div aria-label={`ราคาชุดคอร์ส ${price.bundleFormatted} ซื้อแยกวันนี้ ${price.separateCurrentFormatted}`}>
            <div className="flex flex-wrap items-baseline gap-2">
              <strong className="text-3xl font-bold tracking-tight">{price.bundleFormatted}</strong>
              {showRegular ? <s className="text-sm text-muted-foreground">ราคาปกติ {price.separateRegularFormatted}</s> : null}
            </div>
            <p className="mt-1 text-caption text-muted-foreground">ซื้อแยกวันนี้ {price.separateCurrentFormatted}</p>
          </div>
          <Button asChild size="lg">
            <Link href={decisionFacts.actions.discovery.href}>
              ดูชุดคอร์สนี้
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    </Card>
  );
}

