import { Suspense } from 'react';
import MainContent from '@/components/layout/MainContent';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import BundleCourseRow from '@/components/bundle/BundleCourseRow';
import BundleEvidenceSummary from '@/components/bundle/BundleEvidenceSummary';
import { BundleOwnershipProvider } from '@/components/bundle/BundleOwnership';
import BundlePageNotices from '@/components/bundle/BundlePageNotices';
import BundlePurchasePanel, { BundlePurchaseBar } from '@/components/bundle/BundlePurchasePanel';
import PromotionEndRefresh from '@/components/promotion/PromotionEndRefresh';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import NavigationBreadcrumbs from '@/components/layout/NavigationBreadcrumbs';
import SectionHeader from '@/components/layout/SectionHeader';
import { deriveBundleDetailFacts } from '@/lib/bundles/bundle-detail';
import { getExcerpt } from '@/lib/security/sanitize';
import { absoluteUrl, DEFAULT_OG_IMAGE, resolveAbsoluteImageUrl, serializeJsonLd, SITE_URL } from '@/lib/content/seo';
import { Badge } from '@/components/ui/badge';
import { readBundleDetail } from './lookup';

// ADR 0029: cached like the course pages, and purged by admin edits to courses, bundles, tags and reviews.
export const revalidate = 900;

// Each bundle page is made on its first visit, so the build reads no database.
export async function generateStaticParams() {
  return [];
}

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const bundle = await readBundleDetail(slug);
  if (!bundle) return { title: 'ไม่พบชุดคอร์ส' };
  const decisionFacts = deriveBundleDetailFacts(bundle, { now: new Date() });

  const description = bundle.description
    ? getExcerpt(bundle.description, 160)
    : `รวม ${decisionFacts.evidence.courseCount} คอร์สในชุดเดียว ${decisionFacts.price.comparison.label}`;
  const thumbnailUrl = resolveAbsoluteImageUrl(bundle.thumbnailUrl);

  return {
    title: bundle.title,
    description,
    alternates: { canonical: `/bundles/${slug}` },
    openGraph: {
      type: 'website',
      locale: 'th_TH',
      title: bundle.title,
      description,
      url: `/bundles/${slug}`,
      siteName: 'MilerDev',
      images: thumbnailUrl ? [{ url: thumbnailUrl, width: 1200, height: 630, alt: bundle.title }] : [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: bundle.title,
      description,
      images: [thumbnailUrl ?? DEFAULT_OG_IMAGE.url],
    },
  };
}

export default async function BundleDetailPage({ params }: Props) {
  const { slug } = await params;
  const [bundle, promotion] = await Promise.all([readBundleDetail(slug), getSitePromotion()]);

  if (!bundle) notFound();

  const decisionFacts = deriveBundleDetailFacts(bundle, { now: new Date() });
  const offer = { price: decisionFacts.price, actions: decisionFacts.actions };
  const courseContentById = new Map(bundle.courses.map((course) => [course.courseId, course]));
  const bundleDescription = bundle.description
    ? getExcerpt(bundle.description, 160)
    : `รวม ${decisionFacts.evidence.courseCount} คอร์สในชุดเดียว ${decisionFacts.price.comparison.label}`;
  const bundleThumbnailUrl = resolveAbsoluteImageUrl(bundle.thumbnailUrl);
  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: bundle.title,
    description: bundleDescription,
    url: absoluteUrl(`/bundles/${slug}`),
    inLanguage: 'th-TH',
    category: 'ชุดคอร์สออนไลน์',
    image: bundleThumbnailUrl ?? absoluteUrl(DEFAULT_OG_IMAGE.url),
    brand: { '@id': `${SITE_URL}/#organization` },
    offers: {
      '@type': 'Offer',
      price: decisionFacts.price.bundle,
      priceCurrency: 'THB',
      availability: decisionFacts.readiness === 'ready' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: absoluteUrl(`/bundles/${slug}`),
    },
    isRelatedTo: decisionFacts.courses.map((course) => ({
      '@type': 'Course',
      name: course.title,
      url: absoluteUrl(`/courses/${course.slug}`),
    })),
  };
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'หน้าแรก', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'คอร์สทั้งหมด', item: absoluteUrl('/courses') },
      { '@type': 'ListItem', position: 3, name: bundle.title, item: absoluteUrl(`/bundles/${slug}`) },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }} />
      <Navbar promotion={promotion} />
      {promotion?.endsAt ? <PromotionEndRefresh endsAt={promotion.endsAt} /> : null}
      <BundleOwnershipProvider
        bundleId={bundle.id}
        courses={decisionFacts.courses.map((course) => ({ id: course.id, title: course.title, slug: course.slug }))}
        bundleFormatted={decisionFacts.price.bundleFormatted}
      >
        <MainContent className="min-h-screen bg-background text-foreground">
          <Suspense fallback={null}>
            <BundlePageNotices />
          </Suspense>
        <header className="border-b bg-background [background-image:radial-gradient(ellipse_at_80%_0%,color-mix(in_srgb,var(--color-accent-soft)_70%,transparent),transparent_55%)]">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
            <NavigationBreadcrumbs
              className="mb-8"
              items={[
                { href: '/', label: 'หน้าแรก' },
                { href: '/courses', label: 'คอร์สทั้งหมด' },
                { label: bundle.title },
              ]}
            />

            <div className={'flex flex-col gap-8'}>
              <div>
                <Badge variant={'secondary'} className="font-medium">
                  ชุดคอร์ส · {decisionFacts.evidence.courseCount} คอร์ส
                </Badge>
                <h1 className={'mt-4 max-w-4xl text-h1 font-semibold text-balance'}>
                  {bundle.title}
                </h1>
                {bundle.description ? (
                  <p className={'mt-4 max-w-3xl text-lead text-pretty text-muted-foreground'}>
                    {bundle.description}
                  </p>
                ) : null}
              </div>

              <BundleEvidenceSummary evidence={decisionFacts.evidence} />
            </div>
          </div>
        </header>

        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_23rem]">
            <div className="min-w-0">
              <SectionHeader
                id="bundle-path-title"
                title="เส้นทางการเรียนในชุดนี้"
                description="เรียงตามลำดับที่วางไว้ เปิดดูรายละเอียดแต่ละคอร์สได้ก่อนตัดสินใจ"
                className="mb-7"
              />

              <ol className="grid gap-5">
                {decisionFacts.courses.map((course, index) => {
                  const courseContent = courseContentById.get(course.id);
                  return (
                    <li key={course.id}>
                      <BundleCourseRow
                        course={course}
                        description={courseContent?.courseDescription ?? null}
                        thumbnailUrl={courseContent?.courseThumbnail ?? null}
                        position={index + 1}
                      />
                    </li>
                  );
                })}
              </ol>
            </div>

            <BundlePurchasePanel
              bundleId={bundle.id}
              bundleSlug={bundle.slug}
              offer={offer}
              courseCount={decisionFacts.evidence.courseCount}
              totalLessons={decisionFacts.evidence.totalLessons}
            />
          </div>
        </section>
        </MainContent>
        <Footer />
        <BundlePurchaseBar offer={offer} />
      </BundleOwnershipProvider>
    </>
  );
}
