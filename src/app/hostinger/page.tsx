import type { Metadata } from 'next';
import Image from 'next/image';
import { AppWindow, AtSign, Globe, Info, Server, Sparkles, Workflow, type LucideIcon } from 'lucide-react';

import CourseFAQ from '@/components/course/CourseFAQ';
import Footer from '@/components/layout/Footer';
import MainContent from '@/components/layout/MainContent';
import Navbar from '@/components/layout/Navbar';
import SectionHeader from '@/components/layout/SectionHeader';
import CouponCode from '@/components/sponsor/CouponCode';
import HostingerLink from '@/components/sponsor/HostingerLink';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  HOSTINGER_COUPON,
  HOSTINGER_DISCLOSURE,
  HOSTINGER_FAQ_ITEMS,
  HOSTINGER_PATH,
  HOSTINGER_PHOTOS,
  HOSTINGER_PRODUCTS,
  HOSTINGER_STEPS,
  type HostingerProductId,
} from '@/lib/content/hostinger';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { readNavbarSession } from '@/lib/navbar-session';

const title = `Hostinger พร้อมโค้ด ${HOSTINGER_COUPON.code}`;
const description = `เรียนเขียนเว็บแล้วเอาขึ้นออนไลน์กับ Hostinger สปอนเซอร์ของ MilerDev ตั้งแต่ Web Hosting โฮสติ้งเว็บแอป VPS จนถึงโดเมน ใช้โค้ด ${HOSTINGER_COUPON.code} กับระยะเวลา 12 หรือ 24 เดือน`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: HOSTINGER_PATH },
  // The image comes from ./opengraph-image.tsx.
  openGraph: { type: 'website', url: HOSTINGER_PATH, siteName: 'MilerDev', title: `${title} | MilerDev`, description },
  twitter: { card: 'summary_large_image', title: `${title} | MilerDev`, description },
};

const PRODUCT_ICONS: Record<HostingerProductId, LucideIcon> = {
  'web-hosting': Globe,
  'web-apps': AppWindow,
  vps: Server,
  n8n: Workflow,
  'ai-builder': Sparkles,
  domain: AtSign,
};

// The running promotion is read on each request so deploys never cache a build-time fallback.
export const dynamic = 'force-dynamic';

/** A sponsor page for Hostinger: what each product is for, the owner's coupon, and a plain disclosure. */
export default async function HostingerPage() {
  const [promotion, initialSession] = await Promise.all([
    getSitePromotion(),
    readNavbarSession(),
  ]);

  return (
    <>
      <Navbar promotion={promotion} initialSession={initialSession} />
      <MainContent className="overflow-x-clip bg-background text-foreground">
        {/* Framed hero aligned to the shared 80rem container rail, matching the Home hero's proportion. */}
        <section
          aria-labelledby="hostinger-hero-title"
          className="border-b bg-background [background-image:radial-gradient(ellipse_at_80%_0%,color-mix(in_srgb,var(--color-accent-soft)_70%,transparent),transparent_55%)]"
        >
          <div className="container grid items-center gap-8 py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_28rem] lg:gap-14 lg:py-16 xl:grid-cols-[minmax(0,1fr)_32rem] xl:gap-20">
            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-muted shadow-[var(--home-hero-media-shadow)] ring-1 ring-border/70 sm:aspect-[16/9] lg:order-last lg:aspect-[4/5] lg:rounded-3xl">
              <Image
                src={HOSTINGER_PHOTOS.hero.src}
                alt={HOSTINGER_PHOTOS.hero.alt}
                fill
                loading="eager"
                fetchPriority="high"
                sizes="(min-width: 1280px) 32rem, (min-width: 1024px) 28rem, 100vw"
                className="object-cover object-[70%_30%]"
              />
            </div>
            <div className="flex min-w-0 flex-col items-start gap-6">
              <Badge variant="violet">สปอนเซอร์ · Hostinger</Badge>
              <h1 id="hostinger-hero-title" className="text-display font-bold">
                <span className="block">เอาเว็บที่เขียนเอง</span>{' '}
                <span className="block">ขึ้นออนไลน์</span>{' '}
                <span className="block text-link">กับ Hostinger</span>
              </h1>
              <p className="max-w-xl text-lead text-pretty text-muted-foreground">
                เรียนเขียนเว็บจบแล้ว ขั้นต่อไปคือหาที่วางเว็บให้คนอื่นเปิดได้ หน้านี้สรุปว่าบริการไหนของ Hostinger เหมาะกับงานแบบไหน พร้อมโค้ดส่วนลดจากจารย์โอม
              </p>
              <CouponCode />
              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                <HostingerLink>ไปที่ Hostinger</HostingerLink>
                <Button asChild size="hero" variant="heroOutline">
                  <a href="#products">ดูว่าบริการไหนเหมาะกับคุณ</a>
                </Button>
              </div>
              <p className="flex max-w-xl gap-2 text-sm leading-6 text-muted-foreground">
                <Info className="mt-1 size-4 shrink-0" aria-hidden="true" />
                <span>{HOSTINGER_DISCLOSURE}</span>
              </p>
            </div>
          </div>
        </section>

        <section id="products" aria-labelledby="hostinger-products-title" className="scroll-mt-24 border-b bg-muted py-16 sm:py-20 lg:py-24">
          <div className="container">
            <SectionHeader
              id="hostinger-products-title"
              eyebrow="บริการของ Hostinger"
              title="เลือกให้ตรงกับงาน ที่จะเอาขึ้นออนไลน์"
              description="ราคาและรายละเอียดแพ็กเกจเปลี่ยนตามโปรของ Hostinger ดูตัวเลขล่าสุดได้ที่เว็บของเขา"
              action={<HostingerLink variant="outline" size="default">ดูแพ็กเกจทั้งหมด</HostingerLink>}
            />
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {HOSTINGER_PRODUCTS.map((product) => {
                const Icon = PRODUCT_ICONS[product.id];
                return (
                  <li key={product.id} className="flex">
                    <Card className="w-full gap-4 px-6 text-base">
                      <span className="flex size-11 items-center justify-center rounded-xl bg-hue-violet-bg text-hue-violet-fg">
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <div className="flex flex-col gap-1">
                        <h3 className="font-heading text-h3 font-semibold">{product.name}</h3>
                        <p className="text-sm font-semibold text-link">เหมาะกับ: {product.fit}</p>
                      </div>
                      <p className="leading-7 text-muted-foreground">{product.description}</p>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section aria-labelledby="hostinger-steps-title" className="py-16 sm:py-20 lg:py-24">
          <div className="container grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <div className="flex flex-col items-start">
              <SectionHeader id="hostinger-steps-title" eyebrow={`ใช้โค้ด ${HOSTINGER_COUPON.code}`} title="สมัครได้ใน 3 ขั้น" />
              <ol className="mt-8 flex flex-col gap-6">
                {HOSTINGER_STEPS.map((step, index) => (
                  <li key={step.title} className="flex gap-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-hue-violet-bg font-heading text-lg font-bold text-hue-violet-fg">
                      {index + 1}
                    </span>
                    <div className="flex flex-col gap-1 pt-1.5">
                      <h3 className="font-heading text-h3 font-semibold">{step.title}</h3>
                      <p className="leading-7 text-muted-foreground">{step.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <HostingerLink className="mt-8 w-full sm:w-auto">เริ่มที่ Hostinger</HostingerLink>
            </div>
            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl shadow-[var(--home-hero-media-shadow)]">
              <Image
                src={HOSTINGER_PHOTOS.steps.src}
                alt={HOSTINGER_PHOTOS.steps.alt}
                fill
                sizes="(min-width: 1024px) 600px, 100vw"
                className="object-cover object-[62%_40%]"
              />
            </div>
          </div>
        </section>

        <section aria-labelledby="hostinger-faq-title" className="border-y bg-muted py-16 sm:py-20 lg:py-24">
          <div className="container">
            <SectionHeader id="hostinger-faq-title" title="ก่อนกดไปที่ Hostinger" className="mb-8" />
            <CourseFAQ items={HOSTINGER_FAQ_ITEMS} />
          </div>
        </section>

        <section aria-labelledby="hostinger-final-title" className="relative bg-navy text-navy-foreground">
          <div className="container grid items-center gap-8 py-14 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-14 lg:py-20">
            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-navy-border bg-navy-raised lg:order-last lg:aspect-[4/3]">
              <Image
                src={HOSTINGER_PHOTOS.closing.src}
                alt={HOSTINGER_PHOTOS.closing.alt}
                fill
                sizes="(min-width: 1024px) 26rem, 100vw"
                className="object-cover object-[64%_30%]"
              />
            </div>
            <div className="flex min-w-0 flex-col items-start gap-6">
              <SectionHeader id="hostinger-final-title" tone="inverse" title="พร้อมเอาเว็บของคุณ ขึ้นออนไลน์แล้ว" />
              <CouponCode tone="inverse" />
              <HostingerLink className="w-full sm:w-auto">ไปที่ Hostinger</HostingerLink>
            </div>
          </div>
        </section>
      </MainContent>
      <Footer />
    </>
  );
}
