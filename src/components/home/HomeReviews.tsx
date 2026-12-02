'use client';

import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import { Pause, Play, Star } from 'lucide-react';

import SectionHeader from '@/components/layout/SectionHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { HomeReview, HomeReviewSummary } from '@/lib/home/proof';

// Roughly how long each review takes to cross the screen; the loop's length grows with the reviews.
const SECONDS_PER_REVIEW = 7;

function ReviewCard({ review }: { review: HomeReview }) {
  return (
    <Card className="flex-1 border-border/80 bg-card p-7 shadow-[var(--shadow-sm)] sm:p-8">
      <figure className="m-0 flex flex-1 flex-col gap-5">
        <span aria-hidden="true" className="h-8 font-heading text-6xl leading-none text-link">“</span>
        <blockquote className="line-clamp-6 text-lg leading-8 text-pretty">{review.comment}</blockquote>
        <figcaption className="mt-auto flex items-end justify-between gap-4 text-sm">
          <span className="min-w-0">
            <strong className="block font-heading font-semibold wrap-anywhere">{review.reviewerName}</strong>
            <Link href={`/courses/${review.courseSlug}`} className="text-muted-foreground underline-offset-4 hover:text-link hover:underline">
              {review.courseTitle}
            </Link>
          </span>
          <span role="img" aria-label={`${review.rating} จาก 5 ดาว`} className="flex shrink-0 gap-0.5 text-[var(--color-warning-strong)]">
            {Array.from({ length: 5 }, (_, star) => (
              <Star key={star} className={star < review.rating ? 'size-4 fill-current' : 'size-4'} aria-hidden="true" />
            ))}
          </span>
        </figcaption>
      </figure>
    </Card>
  );
}

/**
 * Every quotable verified review in one row that loops (ADR 0021, amended). The row pauses while a pointer
 * or keyboard focus is on it, and with its button (WCAG 2.2.2); with reduced motion it stands still and
 * scrolls sideways instead. Home leaves this section out when there are no reviews.
 */
export default function HomeReviews({ reviews, summary }: { reviews: HomeReview[]; summary: HomeReviewSummary | null }) {
  const [paused, setPaused] = useState(false);
  const loops = reviews.length > 1;
  const cards = reviews.map((review) => (
    <li key={review.id} className="flex w-[min(85vw,24rem)] shrink-0">
      <ReviewCard review={review} />
    </li>
  ));

  return (
    <section
      data-home-section="reviews"
      className="bg-background py-16 sm:py-20 lg:py-24"
      aria-labelledby="home-reviews-title"
    >
      <div className="container">
        <SectionHeader
          id="home-reviews-title"
          eyebrow={summary
            ? `รีวิวที่ยืนยันแล้ว · คะแนนเฉลี่ย ${summary.averageRating.toFixed(1)} จาก ${summary.reviewCount} รีวิว`
            : 'รีวิวที่ยืนยันแล้ว'}
          title="ผู้เรียนจริง พูดถึงคอร์สที่เรียน"
          action={loops ? (
            <Button type="button" variant="outline" aria-pressed={paused} onClick={() => setPaused((current) => !current)} className="motion-reduce:hidden">
              {paused ? <Play data-icon="inline-start" aria-hidden="true" /> : <Pause data-icon="inline-start" aria-hidden="true" />}
              {paused ? 'เลื่อนรีวิวต่อ' : 'หยุดเลื่อนรีวิว'}
            </Button>
          ) : undefined}
        />
      </div>

      <div
        data-paused={paused}
        className="group mt-10 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)] sm:[mask-image:linear-gradient(to_right,transparent,black_6rem,black_calc(100%-6rem),transparent)] lg:[mask-image:linear-gradient(to_right,transparent,black_9rem,black_calc(100%-9rem),transparent)] motion-reduce:overflow-x-auto motion-reduce:[mask-image:none]"
      >
        {/* Two copies of the row move left by one copy, then start again, so the loop has no seam. */}
        <div
          className={loops
            ? 'flex w-max animate-[home-reviews-marquee_var(--marquee-duration)_linear_infinite] group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused] group-data-[paused=true]:[animation-play-state:paused] motion-reduce:animate-none'
            : 'container flex'}
          style={{ '--marquee-duration': `${reviews.length * SECONDS_PER_REVIEW}s` } as CSSProperties}
        >
          <ul aria-label="รีวิวจากผู้เรียน" className="flex gap-5 pr-5">{cards}</ul>
          {loops ? <ul aria-hidden="true" inert className="flex gap-5 pr-5 motion-reduce:hidden">{cards}</ul> : null}
        </div>
      </div>
    </section>
  );
}
