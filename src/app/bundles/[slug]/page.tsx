import PaymentCancellationNotice from '@/components/checkout/PaymentCancellationNotice';
import MainContent from '@/components/layout/MainContent';
import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CircleCheck } from 'lucide-react';
import BundleCourseRow from '@/components/bundle/BundleCourseRow';
import BundleEvidenceSummary from '@/components/bundle/BundleEvidenceSummary';
import BundleEnrollButton from '@/components/bundle/BundleEnrollButton';
import MobileActionBar from '@/components/layout/MobileActionBar';
import BundlePriceSummary from '@/components/bundle/BundlePriceSummary';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import NavigationBreadcrumbs from '@/components/layout/NavigationBreadcrumbs';
import SectionHeader from '@/components/layout/SectionHeader';
import { auth } from '@/lib/auth';
import { toNavbarSession } from '@/lib/navigation-model';
import { deriveBundleDetailFacts, getPublishedBundleDetail, readOwnedBundleCourseIds } from '@/lib/bundles/bundle-detail';
import { getExcerpt } from '@/lib/security/sanitize';
import { absoluteUrl, DEFAULT_OG_IMAGE, serializeJsonLd, SITE_URL } from '@/lib/content/seo';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

interface Props {
  searchParams?: Promise<{ payment?: string | string[] }>;
  params: Promise<{ slug: string }>;
}

function normalizeUrl(url: string | null): string | null {
  if (!url || url.trim() === '') return null;
  if (url.startsWith('http')) return url;
  return `https://${url}`;
}

const readBundleDetail = cache((slug: string) => getPublishedBundleDetail(slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const bundle = await readBundleDetail(slug);
  if (!bundle) return { title: 'ไม่พบชุดคอร์ส' };
  const decisionFacts = deriveBundleDetailFacts(bundle, { now: new Date() });

  const description = bundle.description
    ? getExcerpt(bundle.description, 160)
    : `รวม ${decisionFacts.evidence.courseCount} คอร์สในชุดเดียว ${decisionFacts.price.comparison.label}`;
  const thumbnailUrl = normalizeUrl(bundle.thumbnailUrl);

  return {
    title: bundle.title,
    description,
    alternates: { canonical: `/bundles/${slug}` },
    openGraph: {
      type: 'website',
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

export default async function BundleDetailPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const cancelled = (await searchParams)?.payment === 'cancelled';
  const [bundle, promotion] = await Promise.all([readBundleDetail(slug), getSitePromotion()]);

  if (!bundle) notFound();

  const session = await auth();
  const ownedCourseIds = session?.user
    ? await readOwnedBundleCourseIds(session.user.id, bundle.courses.map((course) => course.courseId))
    : new Set<string>();
  const decisionFacts = deriveBundleDetailFacts(bundle, { now: new Date(), ownedCourseIds });
  const isComplete = decisionFacts.ownership.status === 'complete';
  const courseContentById = new Map(bundle.courses.map((course) => [course.courseId, course]));
  const bundleDescription = bundle.description
    ? getExcerpt(bundle.description, 160)
    : `รวม ${decisionFacts.evidence.courseCount} คอร์สในชุดเดียว ${decisionFacts.price.comparison.label}`;
  const bundleThumbnailUrl = normalizeUrl(bundle.thumbnailUrl);
  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: bundle.title,
    description: bundleDescription,
    url: absoluteUrl(`/bundles/${slug}`),
    inLanguage: 'th-TH',
    category: 'ชุดคอร์สออนไลน์',
    ...(bundleThumbnailUrl && { image: bundleThumbnailUrl }),
    brand: { '@id': `${SITE_URL}/#organization` },
    offers: {
      '@type': 'Offer',
      price: decisionFacts.price.bundle,
      priceCurrency: 'THB',
      availability: decisionFacts.readiness === 'ready' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: absoluteUrl(`/bundles/${slug}`),
    },
    hasPart: decisionFacts.courses.map((course) => ({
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
      <Navbar promotion={promotion} initialSession={toNavbarSession(session)} />
        <MainContent className="min-h-screen bg-background text-foreground">
          {cancelled ? <PaymentCancellationNotice /> : null}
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

            <aside
              id="bundle-action"
              className="scroll-mt-24 lg:sticky lg:top-24 lg:self-start"
              aria-label={isComplete ? 'สถานะสิทธิ์เรียนชุดคอร์ส' : 'สรุปและสมัครชุดคอร์ส'}
            >
              <Card className="border-border/80 shadow-[var(--academy-shadow-card)]">
                <CardHeader className="border-b border-border/60 pb-4">
                  <CardTitle className="text-xl font-semibold">
                    {isComplete ? 'สิทธิ์เรียนชุดคอร์สนี้' : 'เริ่มเส้นทางนี้'}
                  </CardTitle>
                </CardHeader>

                <CardContent className="flex flex-col gap-5 pt-5">
                  {isComplete ? (
                    <Alert variant="success">
                      <CircleCheck aria-hidden="true" />
                      <AlertTitle>คุณมีสิทธิ์เรียนชุดนี้ครบแล้ว</AlertTitle>
                      <AlertDescription>
                        เข้าเรียนได้ทั้ง {decisionFacts.evidence.courseCount} คอร์สในบัญชีของคุณ และรับใบรับรองเมื่อเรียนจบแต่ละคอร์ส
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <BundlePriceSummary price={decisionFacts.price} />
                  )}

                  <dl className="divide-y divide-border/60 text-sm tabular-nums [&_div]:flex [&_div]:justify-between [&_div]:gap-4 [&_div]:py-2.5 [&_div:first-child]:pt-0 [&_div:last-child]:pb-0 [&_dt]:text-muted-foreground [&_dd]:font-medium">
                    <div><dt>คอร์สทั้งหมด</dt><dd>{decisionFacts.evidence.courseCount} คอร์ส</dd></div>
                    <div><dt>เนื้อหาทั้งหมด</dt><dd>{decisionFacts.evidence.totalLessons} บทเรียน</dd></div>
                    <div><dt>ใบรับรอง</dt><dd>ทุกคอร์ส</dd></div>
                    <div><dt>การเข้าถึง</dt><dd>ตลอดชีพ</dd></div>
                  </dl>

                  <BundleEnrollButton
                    bundleId={bundle.id}
                    bundleSlug={bundle.slug}
                    decisionFacts={{
                      price: decisionFacts.price,
                      ownership: decisionFacts.ownership,
                      actions: decisionFacts.actions,
                    }}
                  />
                </CardContent>
                {!isComplete ? (
                  <CardFooter className="border-t border-border/60 pt-4">
                    <p className="text-center text-caption leading-5 text-muted-foreground text-balance">
                      ตรวจสอบคอร์สและยอดชำระก่อนยืนยัน ระบบจะเปิดสิทธิ์หลังการชำระเงินได้รับการตรวจสอบแล้ว
                    </p>
                  </CardFooter>
                ) : null}
              </Card>
            </aside>
          </div>
        </section>
        </MainContent>
      <Footer />
      {decisionFacts.ownership.status === 'complete' ? (
        <MobileActionBar
          targetId="bundle-action"
          summary="คุณมีสิทธิ์เรียนชุดนี้แล้ว"
          actionLabel={decisionFacts.actions.complete.label}
          href={decisionFacts.actions.complete.href}
          hiddenFrom="lg"
        />
      ) : decisionFacts.actions.acquisition.kind !== 'unavailable' ? (
        <MobileActionBar
          targetId="bundle-action"
          summary={decisionFacts.price.isFree ? 'ฟรี' : decisionFacts.price.bundleFormatted}
          hint={decisionFacts.price.comparison.label}
          actionLabel={decisionFacts.actions.acquisition.label}
          href="#bundle-action"
          hiddenFrom="lg"
        />
      ) : null}
    </>
  );
}
