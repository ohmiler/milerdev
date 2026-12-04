import Image from 'next/image';
import { Star } from 'lucide-react';

import SectionHeader from '@/components/layout/SectionHeader';
import { Card } from '@/components/ui/card';
import { FOUNDER } from '@/lib/content/founder';
import type { HomeReview } from '@/lib/home/proof';

/** Who teaches and what verified learners wrote, the same reviews Home picks (ADR 0023). */
export default function SaleProof({
  reviews,
  rating,
}: {
  reviews: readonly HomeReview[];
  rating: { averageRating: number; reviewCount: number } | null;
}) {
  return (
    <section aria-labelledby="sale-proof-title" className="py-16 lg:py-24">
      <div className="mx-auto grid max-w-7xl items-start gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14 lg:px-8">
        <div className="flex flex-col gap-6">
          <SectionHeader id="sale-proof-title" eyebrow="สอนโดยจารย์โอม จากช่อง YouTube MilerDev" title="ผู้เรียนจริงพูดถึงคอร์สของจารย์โอม" />
          <div className="flex items-center gap-4">
            <Image src={FOUNDER.photo} alt="" width={72} height={72} className="size-18 rounded-full object-cover object-[50%_30%]" />
            <div>
              <p className="font-heading text-xl font-semibold">{FOUNDER.name} (จารย์โอม)</p>
              <p className="text-sm text-muted-foreground">{FOUNDER.role}</p>
            </div>
          </div>
          <ul className={`grid gap-3 ${rating ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}>
            {FOUNDER.channelStats.map((stat) => (
              <li key={stat.label} className="min-w-0 rounded-2xl border bg-card p-4">
                <strong className="block font-heading text-xl font-bold tabular-nums sm:text-2xl">{stat.value}</strong>
                <span className="text-caption text-muted-foreground">{stat.label}</span>
              </li>
            ))}
            {rating ? (
              <li className="col-span-2 min-w-0 rounded-2xl border bg-card p-4 sm:col-span-1">
                <strong className="flex items-center gap-1 font-heading text-xl font-bold tabular-nums sm:text-2xl">
                  {rating.averageRating.toFixed(1)}<Star className="size-4 fill-current text-[var(--color-warning-strong)]" aria-hidden="true" />
                </strong>
                <span className="text-caption text-muted-foreground">จาก {rating.reviewCount} รีวิวที่ยืนยันแล้ว</span>
              </li>
            ) : null}
          </ul>
        </div>
        {reviews.length > 0 ? (
          <ul className="grid gap-4">
            {reviews.map((review) => (
              <li key={review.id}>
                <Card className="gap-3 px-6 py-6">
                  <figure className="grid gap-3">
                    <blockquote className="text-base leading-8 text-foreground sm:text-lg">{review.comment}</blockquote>
                    <figcaption className="flex items-center gap-2.5 text-sm text-muted-foreground">
                      <span className="grid size-8 place-items-center rounded-full bg-secondary font-heading font-semibold text-secondary-foreground" aria-hidden="true">
                        {review.reviewerName.charAt(0).toUpperCase()}
                      </span>
                      <span><strong className="font-heading font-semibold text-foreground">{review.reviewerName}</strong> · {review.courseTitle}</span>
                    </figcaption>
                  </figure>
                </Card>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
