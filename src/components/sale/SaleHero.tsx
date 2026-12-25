import Link from 'next/link';
import { ArrowRight, Award, Clock, Infinity as InfinityIcon, Star } from 'lucide-react';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import SaleCountdown from '@/components/sale/SaleCountdown';
import { Button } from '@/components/ui/button';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { splitDiscountLabel, type SaleBundleOffer } from '@/lib/sale/sale-offer';
import { cn } from '@/lib/utils';

export type SaleCover = { slug: string; title: string; thumbnailUrl: string | null };

/**
 * The sale's first screen on white (ADR 0023): the discount, the bundle line, the time left and the two ways
 * to buy, beside the bundle's covers on navy.
 */
export default function SaleHero({
  name,
  label,
  endsAt,
  lead,
  bundle,
  bundleLine,
  covers,
  rating,
}: {
  name: string;
  label: string;
  endsAt: string | null;
  lead: string;
  bundle: SaleBundleOffer | null;
  bundleLine: string | null;
  covers: SaleCover[];
  rating: { averageRating: number; reviewCount: number } | null;
}) {
  const { lead: before, highlight, rest } = splitDiscountLabel(label);
  const shownCovers = covers.slice(0, 4);

  return (
    <section aria-labelledby="sale-title" className="border-b bg-background [background-image:radial-gradient(ellipse_at_80%_0%,color-mix(in_srgb,var(--color-accent-soft)_70%,transparent),transparent_55%)]">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pt-8 pb-11 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14 lg:px-8 lg:pt-16 lg:pb-18">
        <div className="flex flex-col items-start gap-6">
          <p className="inline-flex items-center gap-2 rounded-full bg-discount px-4 py-1.5 font-heading text-sm font-semibold text-discount-foreground">
            <Clock className="size-4" aria-hidden="true" />
            {name}{endsAt ? ` · ถึง ${formatPromotionEnd(endsAt)}` : null}
          </p>
          <h1 id="sale-title" className="font-heading text-display font-bold text-balance">
            {before}<span className="text-discount">{highlight}</span>{rest}
            {bundleLine ? <span className="mt-2.5 block text-h2 font-semibold">{bundleLine}</span> : null}
          </h1>
          <p className="max-w-xl text-lead leading-8 text-muted-foreground text-pretty">{lead}</p>
          {endsAt ? <SaleCountdown endsAt={endsAt} /> : null}
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            {bundle ? (
              <Button asChild size="hero" variant="hero">
                <a href="#pack">ซื้อแพ็ก {bundle.courseCount} คอร์ส {bundle.priceFormatted}<ArrowRight data-icon="inline-end" aria-hidden="true" /></a>
              </Button>
            ) : null}
            <Button asChild size="hero" variant="heroOutline">
              <a href="#courses">ดูคอร์สเดี่ยว{highlight ? `${highlight.startsWith('ลด') ? '' : 'ลด '}${highlight}` : 'ลดราคา'}</a>
            </Button>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {rating ? (
              <li className="inline-flex items-center gap-2">
                <span className="flex gap-0.5" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const filled = star <= Math.round(rating.averageRating);
                    return (
                      <Star
                        key={star}
                        className={cn('size-4', filled ? 'fill-current text-warning' : 'text-muted-foreground/50')}
                        fill={filled ? 'currentColor' : 'none'}
                      />
                    );
                  })}
                </span>
                {rating.averageRating.toFixed(1)} จาก {rating.reviewCount} รีวิวที่ยืนยันแล้ว
              </li>
            ) : null}
            <li className="inline-flex items-center gap-2"><InfinityIcon className="size-4 text-link" aria-hidden="true" />เรียนได้ตลอดชีพ</li>
            <li className="inline-flex items-center gap-2"><Award className="size-4 text-link" aria-hidden="true" />ใบรับรองเมื่อเรียนครบ</li>
          </ul>
        </div>

        {shownCovers.length > 0 ? (
          <div className="relative rounded-2xl bg-navy p-4 text-navy-foreground shadow-[var(--academy-shadow-card)] [background-image:radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_18%,transparent),transparent_58%)] sm:p-6">
            {bundle?.savingsRegularFormatted ? (
              <p className="absolute -top-4 right-6 rounded-full bg-discount px-4.5 py-2 font-heading font-bold text-discount-foreground shadow-lg">
                ประหยัด {bundle.savingsRegularFormatted}
              </p>
            ) : null}
            <ul
              className={shownCovers.length === 1 ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}
              aria-label={bundle ? `คอร์สใน ${bundle.title}` : 'คอร์สที่ลดราคา'}
            >
              {shownCovers.map((course, index) => {
                const cover = resolveCoverImage(course.thumbnailUrl);
                const leadBento = shownCovers.length === 3 && index === 0;
                return (
                  <li
                    key={course.slug}
                    className={leadBento
                      ? 'relative col-span-2 aspect-[21/9] overflow-hidden rounded-xl bg-navy-raised ring-1 ring-navy-border'
                      : 'relative aspect-video overflow-hidden rounded-xl bg-navy-raised ring-1 ring-navy-border'}
                  >
                    <CourseCoverImage
                      cover={cover}
                      fallback={<CourseArtwork title={course.title} slug={course.slug} compact />}
                      alt={`ปกคอร์ส ${course.title}`}
                      width={480}
                      height={270}
                      sizes="(min-width: 1024px) 15rem, 45vw"
                      preload={index === 0}
                      fetchPriority={index === 0 ? 'high' : undefined}
                      className="size-full object-cover"
                    />
                  </li>
                );
              })}
            </ul>
            {bundle ? (
              <div className="mt-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                <div>
                  <p className="text-sm text-navy-muted-foreground">{bundle.title} · {bundle.courseCount} คอร์ส</p>
                  <p className="font-heading text-4xl leading-none font-bold tabular-nums sm:text-5xl">{bundle.priceFormatted}</p>
                </div>
                {bundle.savingsRegularFormatted ? <p className="text-navy-muted-foreground tabular-nums">ราคาปกติ <s>{bundle.separateRegularFormatted}</s></p> : null}
              </div>
            ) : (
              <p className="mt-5 text-navy-muted-foreground"><Link href="/courses" className="font-semibold text-link-inverse underline-offset-4 hover:underline">ดูคอร์สทั้งหมด</Link></p>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
