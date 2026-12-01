import Link from 'next/link';
import { Star } from 'lucide-react';

import SectionHeader from '@/components/layout/SectionHeader';
import { Card } from '@/components/ui/card';
import type { HomeReview, HomeReviewSummary } from '@/lib/home/proof';

/** Verified learner reviews as large quotes (ADR 0021). Home leaves this section out when there are none. */
export default function HomeReviews({ reviews, summary }: { reviews: HomeReview[]; summary: HomeReviewSummary | null }) {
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
          title="ผู้เรียนจริง พูดถึงคอร์สนี้"
        />

        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          {reviews.map((review) => (
            <li key={review.id} className="flex">
              <Card className="flex-1 bg-muted/60 p-7 ring-0 sm:p-8">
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
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
