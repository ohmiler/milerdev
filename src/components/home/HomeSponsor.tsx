import Image from 'next/image';
import Link from 'next/link';

import SectionHeader from '@/components/layout/SectionHeader';
import CouponCode from '@/components/sponsor/CouponCode';
import { HOSTINGER_COUPON, HOSTINGER_PATH, HOSTINGER_PHOTOS } from '@/lib/content/hostinger';
import { cn } from '@/lib/utils';

/**
 * Hostinger, the owner's sponsor, between the reviews and the closing (ADR 0021, 0028): one small card. It
 * leads to the sponsor page, which carries the full disclosure, rather than straight to Hostinger.
 * `flushTop` when it follows the reviews, which already end with room on the same white ground.
 */
export default function HomeSponsor({ flushTop = false }: { flushTop?: boolean }) {
  return (
    <section
      data-home-section="sponsor"
      aria-labelledby="home-sponsor-title"
      className={cn('bg-background pb-16 sm:pb-20 lg:pb-24', !flushTop && 'pt-16 sm:pt-20 lg:pt-24')}
    >
      <div className="container">
        <div className="grid overflow-hidden rounded-3xl border bg-card md:grid-cols-[minmax(0,1fr)_18.75rem] xl:grid-cols-[minmax(0,1fr)_27.5rem]">
          <div className="relative h-42.5 bg-muted md:order-last md:h-auto">
            <Image
              src={HOSTINGER_PHOTOS.steps.src}
              alt={HOSTINGER_PHOTOS.steps.alt}
              fill
              sizes="(min-width: 768px) 440px, 100vw"
              className="object-cover object-[60%_22%] md:object-[64%_30%]"
            />
          </div>
          <div className="px-5 pt-5.5 pb-6 md:p-8 xl:px-11 xl:py-9">
            <SectionHeader
              id="home-sponsor-title"
              size="card"
              eyebrow="สปอนเซอร์ · Hostinger"
              title="เรียนจบแล้ว เอาเว็บขึ้นออนไลน์"
            />
            <div className="mt-4.5 flex flex-wrap items-center gap-x-4 gap-y-2.5">
              <CouponCode layout="inline" />
              <Link
                href={HOSTINGER_PATH}
                className="inline-flex min-h-11 items-center rounded-lg font-semibold text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                ดูบริการที่แนะนำ
              </Link>
            </div>
            <p className="mt-3.5 text-sm leading-6 text-pretty text-muted-foreground">
              {HOSTINGER_COUPON.shortTerms} จารย์โอมได้ค่าคอมมิชชันเมื่อคุณซื้อผ่านลิงก์หรือใช้โค้ด
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
