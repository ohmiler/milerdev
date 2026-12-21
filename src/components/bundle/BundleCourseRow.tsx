import Link from 'next/link';
import { ArrowRight, Star } from 'lucide-react';
import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';

import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { formatCourseDuration } from '@/lib/courses/duration';
import { getExcerpt } from '@/lib/security/sanitize';

type BundleCourseRowProps = {
  course: BundleDecisionFacts['courses'][number];
  description: string | null;
  thumbnailUrl: string | null;
  position: number;
};

export default function BundleCourseRow({
  course,
  description,
  thumbnailUrl: rawThumbnailUrl,
  position,
}: BundleCourseRowProps) {
  const cover = resolveCoverImage(rawThumbnailUrl);
  const durationText = formatCourseDuration(course.evidence.knownDurationSeconds);
  const review = course.evidence.verifiedReview;

  return (
    <Card className={'group h-full gap-0 overflow-hidden border-border/80 py-0 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-link/40 hover:shadow-[var(--academy-shadow-card-hover)] motion-reduce:transform-none'}>
      <Link
        className={'grid h-full min-w-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:grid-cols-[12rem_minmax(0,1fr)]'}
        href={`/courses/${course.slug}`}
      >
        <div className={'relative aspect-[16/9] overflow-hidden bg-navy sm:aspect-auto sm:min-h-52'}>
          {cover ? (
            <CourseCoverImage
              cover={cover}
              alt={course.title}
              width={640}
              height={360}
              // The cover column is 12rem from the sm breakpoint and full width below it.
              sizes={'(min-width: 640px) 12rem, 100vw'}
              className={'size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transform-none'}
            />
          ) : (
            <CourseArtwork compact title={course.title} slug={course.slug} />
          )}
          <Badge variant={'outline'} className={'absolute top-3.5 left-3.5 border-navy-border bg-navy/85 font-mono text-navy-foreground backdrop-blur-sm'}>
            {String(position).padStart(2, '0')}
          </Badge>
        </div>

        <div className={'flex min-w-0 flex-col'}>
          <CardHeader className={'pt-5'}>
            <div className={'flex flex-wrap gap-2'}>
              <Badge variant={course.readiness === 'ready' ? 'outline' : 'secondary'}>
                {course.readiness === 'ready' ? 'พร้อมเรียน' : 'กำลังเตรียมเนื้อหา'}
              </Badge>
              {course.owned ? <Badge variant={'secondary'}>มีสิทธิ์เรียนแล้ว</Badge> : null}
              {course.evidence.freePreviewCount > 0 ? (
                <Badge variant={'secondary'}>ทดลองเรียน {course.evidence.freePreviewCount} บท</Badge>
              ) : null}
            </div>
            <CardTitle>
              <h3 className={'break-words text-xl leading-snug font-semibold transition-colors group-hover:text-link'}>
                {course.title}
              </h3>
            </CardTitle>
            {description ? (
              <CardDescription className={'line-clamp-2 break-words leading-6'}>
                {getExcerpt(description, 120)}
              </CardDescription>
            ) : null}
          </CardHeader>

          <CardContent className={'mt-3 flex flex-1 flex-wrap content-start gap-x-4 gap-y-2 text-caption text-muted-foreground tabular-nums'}>
            <span>{course.evidence.lessonCount} บทเรียน</span>
            {durationText ? <span>{durationText}</span> : null}
            {course.evidence.instructorName ? (
              <span>สอนโดย {course.evidence.instructorName}</span>
            ) : null}
            {review ? (
              <span className={'inline-flex items-center gap-1'}>
                <Star className={'size-3.5 fill-current text-warning'} aria-hidden="true" />
                {`${review.average.toFixed(1)} · ${review.count} รีวิว`}
              </span>
            ) : null}
          </CardContent>

          <CardFooter className={'mt-5 flex-wrap justify-between gap-3 border-t py-5 text-sm'}>
            {course.price.effective === 0 ? (
              <strong className={'text-base text-link'}>ฟรี</strong>
            ) : (
              <span className={'flex flex-wrap items-baseline gap-2 tabular-nums'}>
                <span>ราคาปัจจุบัน</span>
                <strong>{course.price.effectiveFormatted}</strong>
                {course.price.hasActiveDiscount ? (
                  <s className={'text-muted-foreground'}>{course.price.regularFormatted}</s>
                ) : null}
              </span>
            )}
            <strong className={'inline-flex items-center gap-1 text-link'}>
              ดูรายละเอียด
              <ArrowRight className={'size-4 transition-transform group-hover:translate-x-1 motion-reduce:transform-none'} aria-hidden="true" />
            </strong>
          </CardFooter>
        </div>
      </Link>
    </Card>
  );
}
