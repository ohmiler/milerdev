import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import { CoursePurchaseUpsellGate } from '@/components/course/CourseDetailClient';
import HomeBundleOffer from '@/components/home/HomeBundleOffer';
import SectionHeader from '@/components/layout/SectionHeader';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import type { CoursePathStep } from '@/lib/courses/course-path';
import { formatCourseDuration } from '@/lib/courses/duration';
import { cn } from '@/lib/utils';

function PathStepCard({ step }: { step: CoursePathStep }) {
  const cover = resolveCoverImage(step.thumbnailUrl);
  const duration = formatCourseDuration(step.durationSeconds);
  const body = (
    <>
      <div className="relative aspect-video overflow-hidden bg-navy">
        {cover ? (
          <CourseCoverImage
            cover={cover}
            alt=""
            width={640}
            height={360}
            sizes="(min-width: 1024px) 24rem, (min-width: 640px) 50vw, 100vw"
            className="size-full object-cover transition-transform duration-300 group-hover/path:scale-[1.025] motion-reduce:transition-none"
          />
        ) : <CourseArtwork title={step.title} slug={step.slug} compact />}
        {step.current ? <Badge className="absolute top-3.5 left-3.5">คอร์สนี้</Badge> : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-6">
        <p className="text-sm font-semibold text-link">{step.step}</p>
        <h3 className="text-h3 font-semibold text-balance">{step.title}</h3>
        {step.lessonCount > 0 ? (
          <p className="text-sm text-muted-foreground">{step.lessonCount} บทเรียน{duration ? ` · ${duration}` : ''}</p>
        ) : null}
        {step.current ? null : (
          <span className="mt-auto inline-flex items-center gap-1.5 pt-3 font-heading text-sm font-semibold text-link">
            ดูคอร์ส<ArrowRight className="size-4 transition-transform group-hover/path:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
          </span>
        )}
      </div>
    </>
  );

  if (step.current) {
    return <Card aria-current="page" className="h-full gap-0 py-0 ring-2 ring-primary">{body}</Card>;
  }
  return (
    <Link href={`/courses/${step.slug}`} className="group/path block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <Card className="h-full gap-0 py-0 transition-[transform,box-shadow,border-color] duration-200 group-hover/path:-translate-y-0.5 group-hover/path:border-link/40 group-hover/path:shadow-[var(--academy-shadow-card-hover)] motion-reduce:transform-none">{body}</Card>
    </Link>
  );
}

/**
 * Where a learner goes after this course: the learning path with this course marked, then the bundle that
 * holds it (ADR 0022). Left out when the course is on no path and in no bundle on sale.
 */
export default function CoursePathSection({
  path,
  bundle,
  covers,
  publishedCount,
}: {
  path: { steps: CoursePathStep[]; next: CoursePathStep | null } | null;
  bundle: PublishedBundle | null;
  covers: ReadonlyMap<string, string | null>;
  publishedCount: number;
}) {
  if (!path && !bundle) return null;
  const title = path
    ? path.next ? `จบคอร์สนี้แล้ว ไปต่อ ${path.next.title}` : 'คอร์สนี้คือขั้นสุดท้ายของเส้นทาง'
    : 'เรียนคอร์สนี้พร้อมคอร์สอื่นในราคาเดียว';

  return (
    <section aria-labelledby="course-next-title" className="bg-muted py-20 lg:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="course-next-title"
          eyebrow={path ? `เส้นทางเรียน ${path.steps.length} ขั้น` : undefined}
          title={title}
          description={path ? 'คอร์สในเส้นทางเรียงต่อกัน เรียนตามลำดับจากพื้นฐานไปจนสร้างเว็บได้เอง' : undefined}
          className="mb-10"
        />
        {path ? (
          <ol className={cn('grid gap-6 sm:grid-cols-2', path.steps.length >= 3 && 'lg:grid-cols-3')}>
            {path.steps.map((step) => <li key={step.slug}><PathStepCard step={step} /></li>)}
          </ol>
        ) : null}
        {bundle ? (
          <CoursePurchaseUpsellGate>
            <div className={path ? 'mt-10' : undefined}>
              <HomeBundleOffer
                bundle={bundle}
                covers={covers}
                coversEveryCourse={bundle.decisionFacts.evidence.courseCount >= publishedCount}
              />
            </div>
          </CoursePurchaseUpsellGate>
        ) : null}
      </div>
    </section>
  );
}
