import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import SectionHeader from '@/components/layout/SectionHeader';
import CouponCode from '@/components/sponsor/CouponCode';
import { Button } from '@/components/ui/button';
import { HOSTINGER_PATH, HOSTINGER_PHOTOS } from '@/lib/content/hostinger';
import { cn } from '@/lib/utils';

/**
 * Hostinger, the owner's sponsor, between the reviews and the closing (ADR 0021, amended). It leads to the
 * sponsor page, which carries the full disclosure and the coupon's terms, rather than straight to Hostinger.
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
        <div className="grid overflow-hidden rounded-[1.75rem] border border-border/80 bg-card shadow-[var(--academy-shadow-card)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          {/* The founder's open hand points at the offer: the photo sits right of the text from lg up. */}
          <div className="relative aspect-[16/10] bg-muted lg:order-last lg:aspect-auto lg:min-h-[28rem]">
            <Image
              src={HOSTINGER_PHOTOS.steps.src}
              alt={HOSTINGER_PHOTOS.steps.alt}
              fill
              sizes="(min-width: 1024px) 680px, 100vw"
              className="object-cover object-[60%_40%]"
            />
          </div>
          <div className="flex flex-col items-start justify-center gap-6 p-6 sm:p-10 lg:p-12">
            <SectionHeader
              id="home-sponsor-title"
              eyebrow="สปอนเซอร์ · Hostinger"
              title={'เรียนจบแล้ว เอาเว็บขึ้นออนไลน์ กับ Hostinger'}
              description="Hostinger เป็นสปอนเซอร์ของ MilerDev มีที่วางเว็บตั้งแต่เว็บแรกจากคอร์ส HTML CSS ไปจนถึงแอป React, Next.js และ VPS ของตัวเอง"
            />
            <CouponCode />
            <Button asChild size="lg" variant="hero" className="w-full sm:w-auto">
              <Link href={HOSTINGER_PATH}>
                ดูบริการที่แนะนำ
                <ArrowRight data-icon="inline-end" aria-hidden="true" />
              </Link>
            </Button>
            <p className="text-sm leading-6 text-muted-foreground">
              ลิงก์ affiliate: จารย์โอมได้ค่าคอมมิชชันเมื่อคุณซื้อผ่านลิงก์หรือใช้โค้ด
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
