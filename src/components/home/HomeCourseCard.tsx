import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';

import HomeCourseCover from '@/components/home/HomeCourseCover';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { CourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { formatCourseDuration } from '@/lib/courses/duration';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { HOME_COURSE_RESULTS } from '@/lib/home/course-showcase';
import { getExcerpt } from '@/lib/security/sanitize';
import { cn } from '@/lib/utils';

interface HomeCourseCardProps {
  title: string;
  slug: string;
  description: string | null;
  thumbnailUrl: string | null;
  decisionFacts: CourseDecisionFacts;
  tags?: Array<{ name: string }>;
  /** Up to two of the course's own learning outcomes, for a course Home has no sentence of its own for. */
  outcomes?: string[];
  /** Where the course stands in the path, in words. */
  eyebrow?: string;
  /** The course's first free lesson. With it the card offers the free lessons as their own link. */
  freeLessonHref?: string | null;
}

/** A narrow card breaks a title at its spaces only: "Front-End" never splits at the hyphen. */
function keepHyphensWhole(title: string): ReactNode {
  return title.split(' ').map((word, index) => (
    <Fragment key={index}>
      {index > 0 ? ' ' : null}
      {word.includes('-') ? <span className="whitespace-nowrap">{word}</span> : word}
    </Fragment>
  ));
}

function HomeCoursePrice({ decisionFacts }: { decisionFacts: CourseDecisionFacts }) {
  const { price, promotion, readiness } = decisionFacts;
  if (readiness === 'preparing') return <p className="font-semibold text-muted-foreground">ยังไม่เปิดลงทะเบียน</p>;
  if (price.isFree) return <p className="font-heading text-3xl font-bold text-link">ฟรี</p>;

  const discount = price.discountPercent;
  return (
    <div
      role="group"
      aria-label={discount === null
        ? `ราคา ${price.effectiveFormatted}`
        : `ราคาพิเศษ ${price.effectiveFormatted} จาก ${price.regularFormatted} ลด ${discount}%`}
      className="flex flex-wrap items-baseline gap-x-2.5 tabular-nums"
    >
      <strong className="font-heading text-3xl font-bold">{price.effectiveFormatted}</strong>
      {discount !== null ? (
        <>
          <s className="text-muted-foreground">{price.regularFormatted}</s>
          <span className="text-sm font-semibold whitespace-nowrap text-discount">
            ลด {discount}%{promotion.endsAt ? ` ถึง ${formatPromotionEnd(promotion.endsAt)}` : ''}
          </span>
        </>
      ) : null}
    </div>
  );
}

/**
 * A course on Home (ADR 0028): its cover, what the learner can make afterwards, and today's price. The
 * catalogue keeps `CourseCard`, which carries the topics, instructor and rating people compare there.
 */
export default function HomeCourseCard({
  title,
  slug,
  description,
  thumbnailUrl,
  decisionFacts,
  tags,
  outcomes,
  eyebrow,
  freeLessonHref = null,
}: HomeCourseCardProps) {
  const { evidence } = decisionFacts;
  const result = HOME_COURSE_RESULTS[slug]
    ?? (outcomes?.length ? outcomes.join(' · ') : description ? getExcerpt(description, 120) : null);
  const facts = [`${evidence.lessonCount} บทเรียน`, formatCourseDuration(evidence.knownDurationSeconds)].filter(Boolean).join(' · ');

  return (
    // The title's link covers the whole card (its ::after), so the free lessons can be a link of their own
    // without nesting one link in another. "ดูรายละเอียด" is that same link drawn as a button; it must never
    // move on press, because a transform would lift it above the link and swallow the click.
    <Card className="group relative h-full gap-0 overflow-hidden rounded-3xl border-0 py-0 text-base shadow-none transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-[var(--academy-shadow-card-hover)] motion-reduce:transform-none">
      <div className="relative aspect-[16/8.4] overflow-hidden border-b border-border/60 bg-muted md:aspect-[16/10]">
        <HomeCourseCover
          title={title}
          slug={slug}
          thumbnailUrl={thumbnailUrl}
          tags={tags}
          sizes="(min-width: 768px) 33vw, 100vw"
        />
        {decisionFacts.readiness === 'preparing' ? (
          <Badge variant="secondary" className="absolute top-4 left-4">กำลังเตรียมเนื้อหา</Badge>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 flex-col p-5 md:p-4.5 lg:p-6">
        {eyebrow ? <p className="text-sm font-semibold text-link">{eyebrow}</p> : null}
        <h3 className="mt-1.5 text-2xl leading-snug font-bold text-balance transition-colors group-hover:text-link md:max-lg:text-xl motion-reduce:transition-none">
          <Link
            href={`/courses/${slug}`}
            data-card-link
            className="after:absolute after:inset-0 after:z-1 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {keepHyphensWhole(title)}
          </Link>
        </h3>
        {result ? <p className="mt-2 leading-7 text-pretty">{result}</p> : null}
        <p className="mt-2.5 text-sm text-muted-foreground tabular-nums">{facts}</p>

        <div className="mt-auto pt-5"><HomeCoursePrice decisionFacts={decisionFacts} /></div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span
            aria-hidden="true"
            className={cn(
              buttonVariants({ size: 'lg' }),
              'flex-1 basis-36 group-hover:bg-[var(--color-primary-hover)] group-active:bg-primary-pressed',
            )}
          >
            ดูรายละเอียด
          </span>
          {evidence.freePreviewCount > 0 && freeLessonHref ? (
            <Link
              href={freeLessonHref}
              aria-label={`ดูฟรี ${evidence.freePreviewCount} บท จาก ${title}`}
              className="relative z-10 inline-flex min-h-11 items-center justify-center rounded-lg px-1 font-semibold text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:max-lg:flex-1 md:max-lg:basis-full"
            >
              ดูฟรี {evidence.freePreviewCount} บท
            </Link>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
