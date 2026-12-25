import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { cn } from '@/lib/utils';

/** A line under the purchase card that offers the bundle holding this course (ADR 0022). */
export default function CourseBundleUpsell({
  bundle,
  covers,
  coversEveryCourse,
  className,
}: {
  bundle: PublishedBundle;
  covers: ReadonlyMap<string, string | null>;
  coversEveryCourse: boolean;
  className?: string;
}) {
  const { decisionFacts } = bundle;
  const count = decisionFacts.evidence.courseCount;

  return (
    <Link
      href={decisionFacts.actions.discovery.href}
      className={cn(
        'group flex items-center gap-3.5 bg-muted px-5 py-4 text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset motion-reduce:transition-none',
        className,
      )}
    >
      <span className="flex shrink-0" aria-hidden="true">
        {decisionFacts.courses.slice(0, 3).map((course, index) => {
          const cover = resolveCoverImage(covers.get(course.slug) ?? null);
          return (
            <span key={course.id} className={cn('relative block h-8 w-12 overflow-hidden rounded-md bg-navy ring-2 ring-muted', index > 0 && '-ml-4')}>
              <CourseCoverImage
                cover={cover}
                fallback={<CourseArtwork title={course.title} slug={course.slug} compact />}
                alt=""
                width={96}
                height={64}
                sizes="3rem"
                className="size-full object-cover"
              />
            </span>
          );
        })}
      </span>
      <span className="min-w-0 flex-1 text-sm leading-snug text-muted-foreground">
        <strong className="block font-heading text-base font-semibold text-foreground">
          {coversEveryCourse ? 'หรือเรียนครบ' : 'หรือเรียนรวม'} {count} คอร์ส {decisionFacts.price.bundleFormatted}
        </strong>
        {bundle.title}
      </span>
      <ArrowRight className="size-4 shrink-0 text-link transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
    </Link>
  );
}
