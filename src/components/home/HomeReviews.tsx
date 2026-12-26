'use client';

import Link from 'next/link';
import { useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';

import SectionHeader from '@/components/layout/SectionHeader';
import { Button } from '@/components/ui/button';
import type { HomeReview, HomeReviewSummary } from '@/lib/home/proof';
import { cn } from '@/lib/utils';

// Roughly how long each review takes to cross the screen; the loop's length grows with the reviews.
const SECONDS_PER_REVIEW = 11;
// Fallback scroll distance (card width + gap) when layout measurements are unavailable.
const DEFAULT_SCROLL_STEP = 454;

// The gap between cards from `sm` up, where the arrows are.
const CARD_GAP = 22;

// The arrows only make sense once the row stands still: after the visitor stops it, or with reduced motion.
// A phone swipes instead, so they stay out of its narrow heading.
const ARROW_CLASS = 'hidden motion-reduce:sm:inline-flex';

function ReviewCard({ review }: { review: HomeReview }) {
  return (
    <figure className="group/review relative m-0 flex flex-1 flex-col rounded-3xl bg-muted p-5.5 sm:px-8 sm:py-7.5">
      <blockquote className="line-clamp-5 text-lg leading-8 font-medium sm:line-clamp-4 sm:text-xl sm:leading-9">{review.comment}</blockquote>
      <figcaption className="mt-auto pt-4.5 text-muted-foreground">
        <strong className="font-semibold text-foreground wrap-anywhere">{review.reviewerName}</strong>{' '}
        <Link
          href={`/courses/${review.courseSlug}#course-reviews`}
          className="underline-offset-4 group-hover/review:text-link group-hover/review:underline after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          เรียน {review.courseTitle}
        </Link>
      </figcaption>
    </figure>
  );
}

/**
 * Every quotable verified review in one row that loops (ADR 0021, 0028). The row pauses while a pointer
 * or keyboard focus is on it, and with its button (WCAG 2.2.2); when paused (or with reduced motion), it
 * removes the edge mask so visitors can scroll smoothly or step through cards with prev/next controls.
 * Home leaves this section out when there are no reviews.
 */
export default function HomeReviews({ reviews, summary }: { reviews: HomeReview[]; summary: HomeReviewSummary | null }) {
  const [paused, setPaused] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const loops = reviews.length > 1;
  const cards = reviews.map((review) => (
    <li key={review.id} className={cn('flex w-75 shrink-0 sm:w-108', paused && 'snap-start')}>
      <ReviewCard review={review} />
    </li>
  ));

  const scrollByCard = (direction: -1 | 1) => {
    const stepScroll = () => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const firstCard = scroller.querySelector('li');
      const cardWidth = firstCard ? firstCard.getBoundingClientRect().width : 0;
      const step = cardWidth > 0 ? cardWidth + CARD_GAP : DEFAULT_SCROLL_STEP;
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
          size="section"
          title="ผู้เรียนจริง พูดถึงคอร์สที่เรียน"
          description={summary ? (
            <span className="inline-flex items-center gap-2">
              <Star className="size-5 shrink-0 fill-current text-star" aria-hidden="true" />
              {summary.averageRating.toFixed(1)} จาก {summary.reviewCount} รีวิวที่ยืนยันแล้ว
            </span>
          ) : undefined}
          className={loops ? 'min-[360px]:flex-row min-[360px]:items-end min-[360px]:justify-between' : undefined}
          action={loops ? (
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" aria-pressed={paused} onClick={togglePaused} className="px-4 motion-reduce:hidden">
                {paused
                  ? <span>เลื่อน<span className="sr-only">รีวิว</span>ต่อ</span>
                  : <span>หยุดเลื่อน<span className="sr-only">รีวิว</span></span>}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="รีวิวก่อนหน้า"
                className={cn(ARROW_CLASS, paused && 'sm:inline-flex')}
                onClick={() => scrollByCard(-1)}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="รีวิวถัดไป"
                className={cn(ARROW_CLASS, paused && 'sm:inline-flex')}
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
          'group mt-6 sm:mt-10',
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
          <ul aria-label="รีวิวจากผู้เรียน" className={cn('flex gap-3 sm:gap-5.5', paused ? 'snap-x snap-mandatory' : 'pr-3 sm:pr-5.5')}>{cards}</ul>
          {loops ? (
            <ul aria-hidden="true" inert className={cn('flex gap-3 pr-3 motion-reduce:hidden sm:gap-5.5 sm:pr-5.5', paused && 'hidden')}>
              {cards}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
