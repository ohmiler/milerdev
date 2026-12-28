import Link from 'next/link';
import { ArrowRight, Award, Clock, Infinity as InfinityIcon, Star } from 'lucide-react';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import DarkOpeningGround from '@/components/layout/DarkOpeningGround';
import SaleCountdown from '@/components/sale/SaleCountdown';
import { Button } from '@/components/ui/button';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { splitDiscountLabel, type SaleBundleOffer } from '@/lib/sale/sale-offer';
import { cn } from '@/lib/utils';

export type SaleCover = { slug: string; title: string; thumbnailUrl: string | null };

/**
 * The sale's first screen on black (ADR 0023; docs/design/system.md, "The Dark Opening"): the discount, the
 * bundle line, the time left and the two ways to buy, beside the bundle's covers. The light sits behind the covers.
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
    <section aria-labelledby="sale-title" className="mx-auto max-w-7xl px-4 text-navy-foreground sm:px-6 lg:px-8">
      <div className="grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-x-14">
        <DarkOpeningGround className="col-span-full row-span-2 row-start-1 lg:row-span-1 lg:row-start-1" />
        <div data-theme="dark" className="col-start-1 row-start-1 flex min-w-0 flex-col items-start gap-6 pt-8 pb-10 lg:self-center lg:pt-16 lg:pb-18">
          <p className="inline-flex items-center gap-2 rounded-full border border-navy-border bg-navy-foreground/10 px-4 py-1.5 font-heading text-sm font-semibold text-promo-inverse">
            <Clock className="size-4" aria-hidden="true" />
            {name}{endsAt ? ` · ถึง ${formatPromotionEnd(endsAt)}` : null}
          </p>
          <h1 id="sale-title" className="font-heading text-display font-bold text-balance">
            {before}<span className="text-promo-inverse">{highlight}</span>{rest}
            {bundleLine ? <span className="mt-2.5 block text-h2 font-semibold">{bundleLine}</span> : null}
          </h1>
          <p className="max-w-xl text-lead leading-8 text-navy-muted-foreground text-pretty">{lead}</p>
          {endsAt ? <SaleCountdown endsAt={endsAt} /> : null}
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            {bundle ? (
              <Button asChild size="hero" variant="brand">
                <a href="#pack">ซื้อแพ็ก {bundle.courseCount} คอร์ส {bundle.priceFormatted}<ArrowRight data-icon="inline-end" aria-hidden="true" /></a>
              </Button>
            ) : null}
            <Button asChild size="hero" variant="inverseOutline">
              <a href="#courses">ดูคอร์สเดี่ยว{highlight ? `${highlight.startsWith('ลด') ? '' : 'ลด '}${highlight}` : 'ลดราคา'}</a>
            </Button>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-navy-muted-foreground">
            {rating ? (
              <li className="inline-flex items-center gap-2">
                <span className="flex gap-0.5" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const filled = star <= Math.round(rating.averageRating);
                    return (
                      <Star
                        key={star}
                        className={cn('size-4', filled ? 'fill-current text-star' : 'text-muted-foreground/50')}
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
          <div className="relative col-start-1 row-start-2 mb-11 rounded-2xl border border-navy-border bg-navy-raised p-4 sm:p-6 lg:col-start-2 lg:row-start-1 lg:mt-16 lg:mb-18 lg:self-center">
            {bundle?.savingsRegularFormatted ? (
              <p className="absolute -top-4 right-6 rounded-full bg-promo-inverse px-4.5 py-2 font-heading font-bold text-navy shadow-lg">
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
                      ? 'relative col-span-2 aspect-[21/9] overflow-hidden rounded-xl bg-navy ring-1 ring-navy-border'
                      : 'relative aspect-video overflow-hidden rounded-xl bg-navy ring-1 ring-navy-border'}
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
