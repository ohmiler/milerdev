'use client';

import Link from 'next/link';
import { useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Star } from 'lucide-react';

import SectionHeader from '@/components/layout/SectionHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { HomeReview, HomeReviewSummary } from '@/lib/home/proof';
import { cn } from '@/lib/utils';

// Roughly how long each review takes to cross the screen; the loop's length grows with the reviews.
const SECONDS_PER_REVIEW = 7;
// Fallback scroll distance (card width + gap) when layout measurements are unavailable.
const DEFAULT_SCROLL_STEP = 404;

function ReviewCard({ review }: { review: HomeReview }) {
  return (
    <Card className="relative flex-1 border-border/80 bg-card p-7 shadow-[var(--shadow-sm)] transition-[border-color,box-shadow] hover:border-link/40 hover:shadow-[var(--academy-shadow-card-hover)] sm:p-8">
      <figure className="m-0 flex flex-1 flex-col gap-5">
        <span aria-hidden="true" className="h-8 font-heading text-6xl leading-none text-link">“</span>
        <blockquote className="line-clamp-6 text-lg leading-8 text-pretty">{review.comment}</blockquote>
        <figcaption className="mt-auto flex items-end justify-between gap-4 text-sm">
          <span className="min-w-0">
            <strong className="block font-heading font-semibold wrap-anywhere">{review.reviewerName}</strong>
            <Link
              href={`/courses/${review.courseSlug}#course-reviews`}
              className="text-muted-foreground underline-offset-4 after:absolute after:inset-0 after:rounded-2xl hover:text-link hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {review.courseTitle}
            </Link>
          </span>
          <span role="img" aria-label={`${review.rating} จาก 5 ดาว`} className="flex shrink-0 gap-0.5 text-warning">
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
 * or keyboard focus is on it, and with its button (WCAG 2.2.2); when paused (or with reduced motion), it
 * removes the edge mask so visitors can scroll smoothly or step through cards with prev/next controls.
 * Home leaves this section out when there are no reviews.
 */
export default function HomeReviews({ reviews, summary }: { reviews: HomeReview[]; summary: HomeReviewSummary | null }) {
  const [paused, setPaused] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const loops = reviews.length > 1;
  const cards = reviews.map((review) => (
    <li key={review.id} className={cn('flex w-[min(calc(100vw-2rem),22rem)] shrink-0 sm:w-[24rem]', paused && 'snap-start')}>
      <ReviewCard review={review} />
    </li>
  ));

  const scrollByCard = (direction: -1 | 1) => {
    const stepScroll = () => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const firstCard = scroller.querySelector('li');
      const cardWidth = firstCard ? firstCard.getBoundingClientRect().width : 0;
      const step = cardWidth > 0 ? cardWidth + 20 : DEFAULT_SCROLL_STEP;
      const prefersReducedMotion = typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const behavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth';
      const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      if (direction < 0 && scroller.scrollLeft <= 4 && maxScroll > 0) {
        scroller.scrollTo({ left: maxScroll, behavior });
        return;
      }
      scroller.scrollBy({ left: direction * step, behavior });
    };

    if (!paused) {
      setPaused(true);
      window.requestAnimationFrame(stepScroll);
    } else {
      stepScroll();
    }
  };

  const togglePaused = () => {
    setPaused((current) => {
      const next = !current;
      if (!next && scrollerRef.current) {
        scrollerRef.current.scrollLeft = 0;
      }
      return next;
    });
  };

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
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" aria-pressed={paused} onClick={togglePaused} className="motion-reduce:hidden">
                {paused ? <Play data-icon="inline-start" aria-hidden="true" /> : <Pause data-icon="inline-start" aria-hidden="true" />}
                {paused ? 'เลื่อนรีวิวต่อ' : 'หยุดเลื่อนรีวิว'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="รีวิวก่อนหน้า"
                onClick={() => scrollByCard(-1)}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="รีวิวถัดไป"
                onClick={() => scrollByCard(1)}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          ) : undefined}
        />
      </div>

      <div
        ref={scrollerRef}
        data-paused={paused}
        className={cn(
          'group mt-10',
          paused
            ? 'overflow-x-auto scroll-smooth motion-reduce:scroll-auto px-4 pb-2 [mask-image:none] sm:px-6 lg:px-8'
            : 'overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)] sm:[mask-image:linear-gradient(to_right,transparent,black_6rem,black_calc(100%-6rem),transparent)] lg:[mask-image:linear-gradient(to_right,transparent,black_9rem,black_calc(100%-9rem),transparent)] motion-reduce:overflow-x-auto motion-reduce:px-4 motion-reduce:pb-2 motion-reduce:[mask-image:none] sm:motion-reduce:px-6 lg:motion-reduce:px-8',
        )}
      >
        {/* Two copies of the row move left by one copy, then start again, so the loop has no seam. */}
        <div
          className={loops
            ? cn(
                'flex w-max',
                paused
                  ? 'animate-none'
                  : 'animate-[home-reviews-marquee_var(--marquee-duration)_linear_infinite] group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused] motion-reduce:animate-none',
              )
            : 'container flex'}
          style={{ '--marquee-duration': `${reviews.length * SECONDS_PER_REVIEW}s` } as CSSProperties}
        >
          <ul aria-label="รีวิวจากผู้เรียน" className={cn('flex gap-5', paused ? 'snap-x snap-mandatory' : 'pr-5')}>{cards}</ul>
          {loops ? (
            <ul aria-hidden="true" inert className={cn('flex gap-5 pr-5 motion-reduce:hidden', paused && 'hidden')}>
              {cards}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
