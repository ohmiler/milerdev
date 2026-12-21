import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, PlayCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

import { SALE_FAQ_ITEMS, type FAQItem } from '@/app/faq/faq-data';
import CourseCard from '@/components/course/CourseCard';
import CourseFAQ from '@/components/course/CourseFAQ';
import Footer from '@/components/layout/Footer';
import MainContent from '@/components/layout/MainContent';
import MobileActionBar from '@/components/layout/MobileActionBar';
import Navbar from '@/components/layout/Navbar';
import SectionHeader from '@/components/layout/SectionHeader';
import SaleCountdown from '@/components/sale/SaleCountdown';
import SaleHero from '@/components/sale/SaleHero';
import SalePack from '@/components/sale/SalePack';
import SaleProof from '@/components/sale/SaleProof';
import ShareButtons from '@/components/sale/ShareButtons';
import { Button } from '@/components/ui/button';
import { auth } from '@/lib/auth';
import { deriveBundleDetailFacts, getPublishedBundleDetail, readOwnedBundleCourseIds } from '@/lib/bundles/bundle-detail';
import { absoluteUrl, DEFAULT_OG_IMAGE, serializeJsonLd, SITE_URL } from '@/lib/content/seo';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { getHomeReviews, getHomeReviewSummary } from '@/lib/home/proof';
import { readNavbarSession } from '@/lib/navbar-session';
import { toNavbarSession } from '@/lib/navigation-model';
import { readSale } from '@/lib/sale/read-sale';
import {
  describeBundleLine,
  describeSaleName,
  describeSaleSeo,
  formatSaleEnd,
} from '@/lib/sale/sale-offer';

// ADR 0023: prices, the end date and the member's courses are read on every request.
export const dynamic = 'force-dynamic';

const SALE_PATH = '/sale';

const readCurrentSale = cache(() => {
  const now = new Date();
  return readSale(now).then((sale) => ({ ...sale, now }));
});

export async function generateMetadata(): Promise<Metadata> {
  const { promotion, courses, offer } = await readCurrentSale();
  if (!promotion) {
    const endedTitle = 'โปรโมชันนี้จบแล้ว';
    const endedDescription = 'ดูคอร์สเขียนโปรแกรมภาษาไทยของ MilerDev ในราคาปัจจุบัน';
    return {
      title: endedTitle,
      description: endedDescription,
      alternates: { canonical: SALE_PATH },
      robots: { index: false, follow: true },
      openGraph: {
        type: 'website',
        locale: 'th_TH',
        url: SALE_PATH,
        siteName: 'MilerDev',
        title: `${endedTitle} | MilerDev`,
        description: endedDescription,
        images: [DEFAULT_OG_IMAGE],
      },
      twitter: {
        card: 'summary_large_image',
        title: `${endedTitle} | MilerDev`,
        description: endedDescription,
        images: [DEFAULT_OG_IMAGE.url],
      },
    };
  }
  const seo = describeSaleSeo({ promotion, bundle: offer, courseTitles: courses.map((course) => course.title) });
  return {
    title: seo.title,
    description: seo.description,
    alternates: { canonical: SALE_PATH },
    // The image comes from ./opengraph-image.tsx, made from the same prices.
    openGraph: { type: 'website', locale: 'th_TH', url: SALE_PATH, siteName: 'MilerDev', title: `${seo.title} | MilerDev`, description: seo.description },
    twitter: { card: 'summary_large_image', title: `${seo.title} | MilerDev`, description: seo.description },
  };
}

export default async function SalePage() {
  const { now, promotion, courses, bundle, offer } = await readCurrentSale();

  if (!promotion) {
    const initialSession = await readNavbarSession();
    return (
      <>
        <Navbar promotion={null} initialSession={initialSession} />
        <MainContent className="bg-background text-foreground [background-image:radial-gradient(ellipse_at_50%_0%,color-mix(in_srgb,var(--color-accent-soft)_65%,transparent),transparent_55%)]">
          <section aria-labelledby="sale-ended-title" className="mx-auto flex max-w-2xl flex-col items-center gap-5 px-5 py-24 text-center sm:py-32">
            <Badge variant="secondary" className="font-medium">โปรโมชันสิ้นสุดแล้ว</Badge>
            <h1 id="sale-ended-title" className="text-h1 font-semibold text-balance">โปรโมชันนี้จบแล้ว</h1>
            <p className="text-lead text-muted-foreground text-pretty">ขอบคุณที่สนใจ ดูคอร์สทั้งหมดในราคาปัจจุบัน และดูบทเรียนทดลองได้ฟรีก่อนตัดสินใจ</p>
            <div className="mt-2 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
              <Button asChild size="hero" variant="hero"><Link href="/courses">ดูคอร์สทั้งหมด<ArrowRight data-icon="inline-end" aria-hidden="true" /></Link></Button>
              <Button asChild size="hero" variant="heroOutline"><Link href="/courses?preview=free"><PlayCircle data-icon="inline-start" aria-hidden="true" />ดูบทเรียนทดลองฟรี</Link></Button>
            </div>
          </section>
        </MainContent>
        <Footer />
      </>
    );
  }

  const [bundleDetail, session, reviews, rating] = await Promise.all([
    bundle ? getPublishedBundleDetail(bundle.slug) : Promise.resolve(null),
    auth(),
    getHomeReviews(),
    getHomeReviewSummary(),
  ]);
  const ownedCourseIds = session?.user && bundleDetail
    ? await readOwnedBundleCourseIds(session.user.id, bundleDetail.courses.map((course) => course.courseId))
    : new Set<string>();
  const bundleFacts = bundleDetail ? deriveBundleDetailFacts(bundleDetail, { now, ownedCourseIds }) : null;

  const name = describeSaleName(promotion.endsAt);
  const onSale = courses.filter((course) => course.decisionFacts.promotion.isActive && !course.decisionFacts.price.isFree);
  const lessonCount = courses.reduce((sum, course) => sum + course.decisionFacts.evidence.lessonCount, 0);
  const lead = `คอร์สเขียนเว็บภาษาไทยของจารย์โอม ${courses.length} คอร์ส ${lessonCount.toLocaleString('th-TH')} บทเรียน เรียงจากพื้นฐานไปจนสร้างเว็บได้เอง ชำระครั้งเดียว เรียนได้ตลอดชีพ`;
  const seo = describeSaleSeo({ promotion, bundle: offer, courseTitles: courses.map((course) => course.title) });
  const covers = bundleDetail
    ? bundleDetail.courses.map((course) => ({ slug: course.courseSlug, title: course.courseTitle, thumbnailUrl: course.courseThumbnail }))
    : courses.map((course) => ({ slug: course.slug, title: course.title, thumbnailUrl: course.thumbnailUrl }));
  const faq: FAQItem[] = [
    ...(promotion.endsAt
      ? [{
          q: 'โปรนี้ถึงเมื่อไหร่?',
          a: `ราคาโปรใช้ถึงวันที่ ${formatSaleEnd(promotion.endsAt)}${offer ? ` ทั้งคอร์สเดี่ยวและชุดคอร์ส ${offer.courseCount} คอร์ส ${offer.priceFormatted}` : ''}`,
        }]
      : []),
    ...SALE_FAQ_ITEMS,
  ];
  const productJsonLd = offer && bundleFacts ? {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: offer.title,
    description: seo.description,
    url: absoluteUrl(SALE_PATH),
    image: absoluteUrl('/sale/opengraph-image'),
    inLanguage: 'th-TH',
    category: 'ชุดคอร์สออนไลน์',
    brand: { '@id': `${SITE_URL}/#organization` },
    offers: {
      '@type': 'Offer',
      price: bundleFacts.price.bundle,
      priceCurrency: 'THB',
      ...(promotion.endsAt && { priceValidUntil: promotion.endsAt.slice(0, 10) }),
      availability: bundleFacts.readiness === 'ready' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: absoluteUrl(SALE_PATH),
    },
    isRelatedTo: bundleFacts.courses.map((course) => ({ '@type': 'Course', name: course.title, url: absoluteUrl(`/courses/${course.slug}`) })),
  } : null;

  return (
    <>
      {productJsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }} /> : null}
      {/* Already on /sale, so omit the top PromotionBar that links back to /sale. */}
      <Navbar promotion={null} initialSession={toNavbarSession(session)} />
      <MainContent className="bg-background text-foreground">
        <SaleHero
          name={name}
          label={promotion.label}
          endsAt={promotion.endsAt}
          lead={lead}
          bundle={offer}
          bundleLine={offer ? describeBundleLine(offer) : null}
          covers={covers}
          rating={rating}
        />

        {offer && bundleDetail && bundleFacts ? <SalePack offer={offer} bundle={bundleDetail} decisionFacts={bundleFacts} /> : null}

        {onSale.length > 0 ? (
          <section id="courses" aria-labelledby="sale-courses-title" className="scroll-mt-24 bg-muted py-16 lg:py-24">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <SectionHeader
                id="sale-courses-title"
                eyebrow="หรือเลือกเฉพาะคอร์สที่ต้องการ"
                title={`${promotion.label}${promotion.endsAt ? ` ถึง ${formatPromotionEnd(promotion.endsAt)}` : ''}`}
                className="mb-10"
              />
              <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {onSale.map((course) => (
                  <li key={course.id} className="min-w-0">
                    <CourseCard
                      id={course.id}
                      title={course.title}
                      slug={course.slug}
                      description={course.description}
                      thumbnailUrl={course.thumbnailUrl}
                      decisionFacts={course.decisionFacts}
                      tags={course.tags}
                      outcomes={course.outcomes}
                      eyebrow={course.step}
                      freeLessonHref={course.freeLessonHref}
                    />
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        <SaleProof reviews={reviews} rating={rating} />

        <section aria-labelledby="sale-faq-title" className="bg-muted py-16 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <SectionHeader id="sale-faq-title" title="คำถามเกี่ยวกับโปรนี้" className="mb-8" />
            <CourseFAQ items={faq} />
          </div>
        </section>

        <section aria-labelledby="sale-share-title" className="py-16 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-border/80 bg-muted px-5 py-10 text-center sm:px-10 sm:py-12">
              <SectionHeader id="sale-share-title" title="ชวนเพื่อนมาเรียนด้วยกัน" className="items-center [&_h2]:text-center" />
              <p className="text-muted-foreground">แชร์โปรนี้ให้เพื่อนที่อยากเริ่มเขียนเว็บ{promotion.endsAt ? ` ก่อนหมดเขต ${formatPromotionEnd(promotion.endsAt)}` : ''}</p>
              <ShareButtons url={absoluteUrl(SALE_PATH)} text={seo.title} />
            </div>
          </div>
        </section>

        <section aria-labelledby="sale-final-title" className="bg-navy text-navy-foreground [background-image:radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_18%,transparent),transparent_58%)]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-8 px-4 py-14 sm:px-6 lg:px-8 lg:py-18">
            <div className="flex flex-col gap-4">
              <h2 id="sale-final-title" className="text-h2 font-semibold text-balance">
                {promotion.endsAt ? `โปรจบ ${formatSaleEnd(promotion.endsAt).replace(/ \d{4} /, ' ')}` : name}
              </h2>
              {promotion.endsAt ? <SaleCountdown endsAt={promotion.endsAt} tone="inverse" /> : null}
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              {offer ? <Button asChild size="hero" variant="hero"><a href="#pack">ซื้อชุดคอร์ส {offer.priceFormatted}</a></Button> : null}
              <Button asChild size="hero" variant="inverseOutline">
                <a href="#courses">ดูคอร์สเดี่ยว</a>
              </Button>
            </div>
          </div>
        </section>
      </MainContent>
      <Footer />
      {offer ? (
        <MobileActionBar
          targetId="sale-pack-action"
          summary={offer.priceFormatted}
          regular={offer.savingsRegularFormatted ? offer.separateRegularFormatted : null}
          hint={`ชุดคอร์ส ${offer.courseCount} คอร์ส${promotion.endsAt ? ` · ถึง ${formatPromotionEnd(promotion.endsAt)}` : ''}`}
          actionLabel="ซื้อชุดคอร์ส"
          ariaLabel="ทางลัดไปชุดคอร์สราคาพิเศษ"
          href="#pack"
          hiddenFrom="lg"
        />
      ) : null}
    </>
  );
}
