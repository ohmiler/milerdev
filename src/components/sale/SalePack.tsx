import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';

import { BundleBuyButton, BundleOwnershipProvider } from '@/components/bundle/BundleOwnership';
import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import SectionHeader from '@/components/layout/SectionHeader';
import { Badge } from '@/components/ui/badge';
import type { PublishedBundleDetail } from '@/lib/bundles/bundle-detail';
import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { formatCourseDuration } from '@/lib/courses/duration';
import type { SaleBundleOffer } from '@/lib/sale/sale-offer';

/**
 * The bundle on offer, its courses and what it saves, with the bundle checkout itself (ADR 0023). The buy
 * button is the bundle page's own, so ownership, pricing and payment stay in one place.
 */
export default function SalePack({
  offer,
  bundle,
  decisionFacts,
}: {
  offer: SaleBundleOffer;
  bundle: PublishedBundleDetail;
  decisionFacts: BundleDecisionFacts;
}) {
  const thumbnails = new Map(bundle.courses.map((course) => [course.courseId, course.courseThumbnail]));
  const duration = formatCourseDuration(decisionFacts.evidence.knownDurationSeconds);

  return (
    <section id="pack" aria-labelledby="pack-title" className="scroll-mt-24 py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="pack-title"
          eyebrow="ข้อเสนอที่คุ้มที่สุดของเดือนนี้"
          title={offer.coversEveryCourse ? 'แพ็กเดียว ครบทั้งเส้นทางเขียนเว็บ' : `${offer.courseCount} คอร์สในแพ็กเดียว`}
          description={`${decisionFacts.courses.map((course) => course.title).join(' · ')} เข้าเรียนได้ทุกคอร์สทันทีหลังชำระเงิน`}
          className="mb-10"
        />
        <div className="grid overflow-hidden rounded-2xl bg-navy text-navy-foreground shadow-[var(--academy-shadow-card)] [background-image:radial-gradient(ellipse_at_top_left,color-mix(in_srgb,var(--color-accent)_16%,transparent),transparent_55%)] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
          <div className="flex flex-col gap-5 p-6 sm:p-10">
            <Badge className="h-auto bg-background/10 px-3.5 py-1 text-sm text-link-inverse">
              {offer.courseCount} คอร์ส · {offer.lessonCount} บทเรียน{duration ? ` · ${duration}` : ''}
            </Badge>
            <h3 className="text-h3 font-semibold text-balance sm:text-3xl">{offer.title}</h3>
            <ol className="border-t border-navy-border">
              {decisionFacts.courses.map((course) => {
                const cover = resolveCoverImage(thumbnails.get(course.id) ?? null);
                const courseDuration = formatCourseDuration(course.evidence.knownDurationSeconds);
                return (
                  <li key={course.id} className="border-b border-navy-border">
                    <Link
                      href={`/courses/${course.slug}`}
                      className="group -mx-2 flex items-center gap-3.5 rounded-xl px-2 py-3.5 transition-colors hover:bg-background/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link-inverse focus-visible:ring-offset-2 focus-visible:ring-offset-navy sm:gap-4"
                    >
                      <span className="relative block aspect-video w-16 shrink-0 overflow-hidden rounded-lg bg-navy-raised ring-1 ring-navy-border sm:w-20" aria-hidden="true">
                        <CourseCoverImage
                          cover={cover}
                          fallback={<CourseArtwork title={course.title} slug={course.slug} compact />}
                          alt=""
                          width={160}
                          height={90}
                          sizes="5rem"
                          className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03] motion-reduce:transform-none"
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block font-heading font-semibold transition-colors group-hover:text-link-inverse">{course.title}</strong>
                        <span className="text-sm text-navy-muted-foreground">{course.lessonCount} บทเรียน{courseDuration ? ` · ${courseDuration}` : ''}</span>
                      </span>
                      <span className="shrink-0 text-right text-sm text-navy-muted-foreground tabular-nums">
                        {course.price.hasActiveDiscount ? <s className="block">{course.price.regularFormatted}</s> : null}
                        {course.price.effectiveFormatted}
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-navy-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-link-inverse motion-reduce:transform-none" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
          <div id="sale-pack-action" className="flex flex-col justify-center gap-4.5 bg-navy-raised p-6 sm:p-10">
            <ul aria-label="เทียบราคา" className="grid gap-2.5 tabular-nums">
              {offer.savingsRegularFormatted ? (
                <li className="flex justify-between gap-3 text-navy-muted-foreground"><span>ราคาปกติ {offer.courseCount} คอร์ส</span><s>{offer.separateRegularFormatted}</s></li>
              ) : null}
              {offer.separateCurrentFormatted !== offer.separateRegularFormatted ? (
                <li className="flex justify-between gap-3 text-navy-muted-foreground"><span>ซื้อแยกช่วงโปร</span><s>{offer.separateCurrentFormatted}</s></li>
              ) : null}
              <li className="flex items-baseline justify-between gap-3 border-t border-navy-border pt-3">
                <span>ราคาแพ็ก</span>
                <strong className="font-heading text-5xl leading-none font-bold">{offer.priceFormatted}</strong>
              </li>
            </ul>
            {offer.savingsTodayFormatted ? (
              <p className="self-start rounded-full bg-discount px-3.5 py-1 font-heading text-sm font-semibold text-discount-foreground">
                ถูกกว่าซื้อแยกช่วงโปรอีก {offer.savingsTodayFormatted}
              </p>
            ) : null}
            <ul className="grid gap-2 text-sm text-navy-muted-foreground">
              {['ชำระครั้งเดียว เรียนได้ตลอดชีพ', 'ใบรับรองเมื่อเรียนครบแต่ละคอร์ส', 'ดูบทเรียนทดลองของทุกคอร์สได้ฟรีก่อนซื้อ'].map((item) => (
                <li key={item} className="flex items-start gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-link-inverse" aria-hidden="true" />{item}</li>
              ))}
            </ul>
            <div className="flex flex-col gap-4 [&_[data-slot=empty]]:border-border [&_[data-slot=empty]]:bg-card [&_[data-slot=empty]]:p-6 [&_[data-slot=empty]]:text-card-foreground">
              <BundleOwnershipProvider
                bundleId={bundle.id}
                courses={decisionFacts.courses.map(({ id, title, slug }) => ({ id, title, slug }))}
                bundleFormatted={decisionFacts.price.bundleFormatted}
              >
                <BundleBuyButton
                  bundleId={bundle.id}
                  bundleSlug={bundle.slug}
                  price={decisionFacts.price}
                  actions={decisionFacts.actions}
                  size="lg"
                />
              </BundleOwnershipProvider>
            </div>
            <p className="text-center text-sm text-navy-muted-foreground text-balance">จ่ายด้วยบัตรหรือ PromptPay · ได้เรียนทันทีหลังชำระสำเร็จ</p>
          </div>
        </div>
      </div>
    </section>
  );
}
