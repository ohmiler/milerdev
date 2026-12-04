import Link from 'next/link';
import { ViewTransition } from 'react';
import { ArrowRight, BookOpen, Clock3, PlayCircle, Star } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { getExcerpt } from '@/lib/security/sanitize';
import type { CourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { formatCourseDuration } from '@/lib/courses/duration';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { courseCoverTransitionName } from '@/lib/courses/view-transition';

interface Tag { id: string; name: string; slug: string }
interface CourseCardProps {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  thumbnailUrl: string | null;
  decisionFacts: CourseDecisionFacts;
  tags?: Tag[];
  outcomes?: string[];
  // A short label above the title, such as a learning-path step.
  eyebrow?: string;
  // The course's first free preview lesson. With it the card offers the lesson as its own link.
  freeLessonHref?: string | null;
  // Marks above-the-fold catalog covers as eager high-priority LCP candidates.
  eager?: boolean;
}

export default function CourseCard({
  title,
  slug,
  description,
  thumbnailUrl: rawThumbnailUrl,
  decisionFacts,
  tags,
  outcomes,
  eyebrow,
  freeLessonHref = null,
  eager = false,
}: CourseCardProps) {
  const { evidence, price: pricing } = decisionFacts;
  const displayPrice = pricing.effective;
  const showOriginalPrice = pricing.discountPercent !== null;
  const discountPercent = pricing.discountPercent ?? 0;
  const promotionEndsAt = decisionFacts.promotion.endsAt;
  const instructorName = evidence.instructorName;
  const lessonCount = evidence.lessonCount;
  const cover = resolveCoverImage(rawThumbnailUrl);
  const durationText = formatCourseDuration(evidence.knownDurationSeconds);
  const hasFreePreview = evidence.freePreviewCount > 0;
  // The topics a card belongs to, named once above the title (the cover artwork may also show them).
  const topicLine = tags?.slice(0, 3).map((tag) => tag.name).join(' · ');

  return (
    // The title's link covers the whole card (its ::after), so the free lesson can be a link of its own
    // without nesting one link in another.
    <div className="group relative h-full rounded-2xl">
      <Card className="h-full gap-0 overflow-hidden border-border/80 py-0 transition-[transform,box-shadow,border-color] duration-200 group-hover:-translate-y-1 group-hover:border-link/40 group-hover:shadow-[var(--academy-shadow-card-hover)] motion-reduce:transform-none">
        {/* One aspect ratio at every width keeps cards in a row the same height. */}
        <div className="relative aspect-[16/9] overflow-hidden border-b border-border/60 bg-navy">
          {/* Morphs into the cover on the course page when the card is opened. */}
          <ViewTransition name={courseCoverTransitionName(slug)} share="morph" default="none">
            {cover
              ? (
                <CourseCoverImage
                  cover={cover}
                  alt={title}
                  width={640}
                  height={360}
                  sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
                  loading={eager ? 'eager' : undefined}
                  fetchPriority={eager ? 'high' : undefined}
                  className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transform-none"
                />
              )
              : <CourseArtwork title={title} slug={slug} tags={tags} />}
          </ViewTransition>
          <div className="absolute top-4 left-4 flex flex-col items-start gap-2">
            {decisionFacts.readiness === 'preparing' ? <Badge variant="secondary">กำลังเตรียมเนื้อหา</Badge> : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <CardContent className="flex flex-1 flex-col px-5 pt-5 sm:px-6 sm:pt-6">
            {eyebrow
              ? <p className="mb-3 text-sm font-semibold text-link">{eyebrow}</p>
              : topicLine ? <p className="mb-2 text-sm font-semibold text-link">{topicLine}</p> : null}
            <h3 className="line-clamp-3 text-xl leading-snug font-semibold text-balance group-hover:text-link">
              {/* A full prefetch lets the course page render in the same commit as the navigation, which the
                  cover morph needs. The course page has no render side effects, so prefetching only reads. */}
              <Link href={`/courses/${slug}`} prefetch data-card-link className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">
                {title}
              </Link>
            </h3>
            {outcomes?.length ? <ul className="mt-4 flex flex-col gap-2 text-sm leading-6 text-muted-foreground">{outcomes.map((outcome) => <li key={outcome} className="flex gap-2"><span className="text-link">✓</span>{outcome}</li>)}</ul> : description ? <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted-foreground">{getExcerpt(description, 120)}</p> : null}
            <div className="mt-auto flex flex-wrap gap-x-4 gap-y-2 pt-5 text-caption text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><BookOpen className="size-3.5" aria-hidden="true" />{lessonCount} บทเรียน</span>
              {durationText ? <span className="inline-flex items-center gap-1.5"><Clock3 className="size-3.5" aria-hidden="true" />{durationText}</span> : null}
              {instructorName ? <span className="basis-full">สอนโดย {instructorName}</span> : null}
              {evidence.verifiedReview ? <span className="inline-flex items-center gap-1.5 tabular-nums"><Star className="size-3.5 fill-current text-[var(--color-warning-strong)]" aria-hidden="true" />{evidence.verifiedReview.average.toFixed(1)} · {evidence.verifiedReview.count} รีวิว</span> : null}
            </div>
            {hasFreePreview && freeLessonHref ? (
              <Link
                href={freeLessonHref}
                className="relative z-10 mt-4 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg text-sm font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <PlayCircle className="size-4" aria-hidden="true" />
                ดูบทเรียนฟรี {evidence.freePreviewCount} บท
              </Link>
            ) : hasFreePreview ? (
              <Badge variant="secondary" className="mt-4 gap-1.5 self-start"><PlayCircle aria-hidden="true" />ทดลองเรียนฟรี {evidence.freePreviewCount} บท</Badge>
            ) : null}
          </CardContent>

          <CardFooter className="mt-5 flex-wrap justify-between gap-x-4 gap-y-3 border-t px-5 py-5 sm:px-6">
            {decisionFacts.readiness === 'preparing' ? (
              <strong className="text-sm text-muted-foreground">ยังไม่เปิดลงทะเบียน</strong>
            ) : (
              <div role="group" aria-label={displayPrice === 0 ? 'ราคา ฟรี' : showOriginalPrice ? `ราคาพิเศษ ${pricing.effectiveFormatted} จาก ${pricing.regularFormatted} ลด ${discountPercent}%` : `ราคา ${pricing.effectiveFormatted}`}>
                {displayPrice === 0 ? <strong className="text-xl text-link">ฟรี</strong> : <div className="flex flex-wrap items-baseline gap-2 tabular-nums"><strong className="text-xl">{pricing.effectiveFormatted}</strong>{showOriginalPrice ? <><s className="text-sm text-muted-foreground">{pricing.regularFormatted}</s><Badge variant="discount">ลด {discountPercent}%</Badge></> : null}</div>}
                {showOriginalPrice && promotionEndsAt ? <p className="mt-1 text-caption text-muted-foreground">ราคานี้ถึง {formatPromotionEnd(promotionEndsAt)}</p> : null}
              </div>
            )}
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-link">{decisionFacts.actions.discovery.label}<ArrowRight className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" /></span>
          </CardFooter>
        </div>
      </Card>
    </div>
  );
}
