import CoursePageNotices from '@/components/course/CoursePageNotices';
import DarkOpeningGround from '@/components/layout/DarkOpeningGround';
import MainContent from '@/components/layout/MainContent';
import { cache, Suspense, ViewTransition } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Image from 'next/image';
// Covers and avatars from admin are external URLs; those use a native img.
import type { Metadata } from 'next';
import { BookOpen, CirclePlay, Clock, Star } from 'lucide-react';
import Navbar from '@/components/layout/Navbar';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import PromotionEndRefresh from '@/components/promotion/PromotionEndRefresh';
import { earliestPromotionEnd } from '@/lib/courses/promotion-display';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import NavigationBreadcrumbs from '@/components/layout/NavigationBreadcrumbs';
import Footer from '@/components/layout/Footer';
import CourseDetailClient, { CourseDetailProvider, CoursePurchaseUpsellGate } from '@/components/course/CourseDetailClient';
import CourseArtwork from '@/components/course/CourseArtwork';
import CourseBundleUpsell from '@/components/course/CourseBundleUpsell';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import CourseFAQ from '@/components/course/CourseFAQ';
import CoursePathSection from '@/components/course/CoursePathSection';
import CourseProjects from '@/components/course/CourseProjects';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { courseCoverTransitionName } from '@/lib/courses/view-transition';
import CourseSectionNav from '@/components/course/CourseSectionNav';
import CourseReviews from '@/components/course/CourseReviews';
import CoursePreviewVideo from '@/components/course/CoursePreviewVideo';
import { COURSE_FAQ_ITEMS } from '@/app/faq/faq-data';
import { db } from '@/lib/db';
import { activeCourseColumns } from '@/lib/db/projections';
import { courses, users, courseTags, tags } from '@/lib/db/schema';
import { readCoursePageLessons } from '@/lib/courses/page-lessons';
import { eq, and } from 'drizzle-orm';
import { extractBunnyVideoInfo, generateSignedVideoUrl, isBunnyVideo } from '@/lib/bunny/stream';
import { normalizePreviewVideoUrl } from '@/lib/video/preview-url';
import { getExcerpt, getSanitizedRichContentCached, htmlToPlainText } from '@/lib/security/sanitize';
import { absoluteUrl, DEFAULT_OG_IMAGE, resolveAbsoluteImageUrl, serializeJsonLd, SITE_URL } from '@/lib/content/seo';
import { FOUNDER } from '@/lib/content/founder';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import CourseDetailSection from '@/components/course/CourseDetailSection';
import CourseFit, { hasCourseFitContent } from '@/components/course/CourseFit';
import CourseInstructorCard, { FounderInstructorCard } from '@/components/course/CourseInstructorCard';
import { Skeleton } from '@/components/ui/skeleton';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { getCourseReviewStats } from '@/lib/courses/review-stats';
import { getPublishedBundles } from '@/lib/bundles/published-bundles';
import { freePreviewsLeadTheCourse, readCourseChapters } from '@/lib/courses/course-chapters';
import { getCoursePageCatalog } from '@/lib/courses/course-page-catalog';
import { pickCourseBundle, planCoursePath } from '@/lib/courses/course-path';
import { formatCourseDuration } from '@/lib/courses/duration';
import { displayTopicName } from '@/lib/courses/topic-name';
import { logError } from '@/lib/error-handler';
import { cn } from '@/lib/utils';

function buildCourseLead(summary: string | null, description: string | null): string | null {
  if (summary?.trim()) return summary.trim();
  if (!description) return null;

  const firstParagraphMatch = description.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
  if (firstParagraphMatch) {
    const firstParagraph = htmlToPlainText(firstParagraphMatch[1]);
    if (firstParagraph.length >= 40 && firstParagraph.length <= 260) {
      return firstParagraph;
    }
  }

  const plain = htmlToPlainText(description);
  if (!plain) return null;
  if (plain.length <= 240) return plain;

  const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
  let result = '';
  for (const { segment } of segmenter.segment(plain)) {
    if (result.length + segment.length > 220) break;
    result += segment;
  }
  return `${(result || plain.slice(0, 220)).trimEnd()}…`;
}

// Revalidated on demand via revalidateCoursePages on admin course/lesson/review edits.
// ADR 0029: no longer than PromotionEndRefresh keeps asking for a new page once a sale ends.
export const revalidate = 900;

// Enable on-demand ISR for course pages without querying MySQL during CI/container builds.
export async function generateStaticParams() {
  return [];
}

// Two columns on a phone, the facts in one row once they fit; an odd last fact on a phone takes the full row.
const FACT_GRID_COLUMNS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-2 sm:grid-cols-3 max-sm:[&>li:last-child]:col-span-2',
  4: 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4',
};

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourse(slug);

  if (!course) {
    return { title: 'ไม่พบคอร์ส' };
  }

  const description = course.summary ?? (course.description ? getExcerpt(course.description, 160) : 'เรียนออนไลน์กับ MilerDev');

  const thumbnailUrl = resolveAbsoluteImageUrl(course.thumbnailUrl);

  return {
    title: course.title,
    description,
    alternates: {
      canonical: `/courses/${slug}`,
    },
    openGraph: {
      type: 'website',
      locale: 'th_TH',
      title: course.title,
      description,
      url: `/courses/${slug}`,
      siteName: 'MilerDev',
      images: thumbnailUrl ? [{
          url: thumbnailUrl,
          width: 1200,
          height: 630,
          alt: course.title,
        }] : [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: course.title,
      description,
      images: [thumbnailUrl ?? DEFAULT_OG_IMAGE.url],
    },
  };
}

const getCourse = cache(async (slug: string) => {
  const [course] = await db
    .select(activeCourseColumns)
    .from(courses)
    .where(and(eq(courses.slug, slug), eq(courses.status, 'published')))
    .limit(1);

  if (!course) return null;

  // Parallelize instructor, lessons, tags, decision evidence and prerequisite queries
  const [instructorResult, courseLessons, courseTagRows, reviewStats, prerequisiteResult] = await Promise.all([
    course.instructorId
      ? db
          .select({
            id: users.id,
            name: users.name,
            avatarUrl: users.avatarUrl,
            headline: users.headline,
            bio: users.bio,
            profileLinks: users.profileLinks,
          })
          .from(users)
          .where(eq(users.id, course.instructorId))
          .limit(1)
      : Promise.resolve([]),
    readCoursePageLessons(course.id),
    db
      .select({ id: tags.id, name: tags.name, slug: tags.slug })
      .from(courseTags)
      .innerJoin(tags, eq(courseTags.tagId, tags.id))
      .where(eq(courseTags.courseId, course.id)),
    getCourseReviewStats(course.id),
    // Link only to a course a visitor can open.
    course.prerequisiteCourseId
      ? db
          .select({ title: courses.title, slug: courses.slug })
          .from(courses)
          .where(and(eq(courses.id, course.prerequisiteCourseId), eq(courses.status, 'published')))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    ...course,
    instructor: instructorResult[0] || null,
    lessons: courseLessons,
    tags: courseTagRows,
    reviewStats,
    prerequisiteCourse: prerequisiteResult[0] || null,
  };
});

export default async function CourseDetailPage({ params }: Props) {
  const { slug } = await params;
  const now = new Date();
  const [course, promotion, catalog, publishedBundles] = await Promise.all([
    getCourse(slug),
    getSitePromotion(),
    getCoursePageCatalog(),
    // The bundle offer is extra; the course page renders without it.
    getPublishedBundles(now).catch((error) => {
      logError(error, { action: 'courses.page_bundles.load_failed' });
      return [];
    }),
  ]);

  if (!course) {
    notFound();
  }

  const normalizedPreviewVideoUrl = normalizePreviewVideoUrl(course.previewVideoUrl);
  const signedPreviewVideoUrl = normalizedPreviewVideoUrl && isBunnyVideo(normalizedPreviewVideoUrl)
    ? (() => {
        const bunnyVideo = extractBunnyVideoInfo(normalizedPreviewVideoUrl);
        return bunnyVideo
          ? generateSignedVideoUrl(bunnyVideo.videoId, 3600, bunnyVideo.libraryId)
          : normalizedPreviewVideoUrl;
      })()
    : normalizedPreviewVideoUrl;

  // Calculate total course duration
  const totalSeconds = course.lessons.reduce((sum: number, l: { videoDuration: number | null }) => sum + (l.videoDuration || 0), 0);
  const freePreviewCount = course.lessons.filter((lesson: { isFreePreview: boolean | null }) => lesson.isFreePreview).length;
  const firstPreviewLesson = course.lessons.find((lesson: { isFreePreview: boolean | null }) => lesson.isFreePreview) || null;
  const durationText = formatCourseDuration(totalSeconds);
  const decisionFacts = deriveCourseDecisionFacts({
    slug: course.slug,
    regularPrice: course.price,
    promotion: course.promoPrice === null
      ? null
      : {
          price: course.promoPrice,
          startsAt: course.promoStartsAt,
          endsAt: course.promoEndsAt,
        },
    lessonCount: course.lessons.length,
    knownDurationSeconds: totalSeconds,
    freePreviewCount,
    instructor: course.instructor ? { name: course.instructor.name } : null,
    verifiedReview: course.reviewStats.totalReviews > 0
      ? {
          average: course.reviewStats.avgRating,
          count: course.reviewStats.totalReviews,
        }
      : null,
  }, { now });
  const displayPrice = decisionFacts.price.effective;
  const saleEndsAt = earliestPromotionEnd([decisionFacts.promotion.endsAt, promotion?.endsAt]);
  const courseReady = decisionFacts.readiness === 'ready';
  const instructorName = decisionFacts.evidence.instructorName;
  const verifiedReview = decisionFacts.evidence.verifiedReview;
  const instructorAvatarUrl = resolveAbsoluteImageUrl(course.instructor?.avatarUrl);
  const courseThumbnailUrl = resolveAbsoluteImageUrl(course.thumbnailUrl);
  const cover = resolveCoverImage(course.thumbnailUrl);
  // An admin-written summary leads; a clean opening paragraph or Thai-word-aware excerpt stays the fallback (ADR 0005).
  const lead = buildCourseLead(course.summary, course.description);
  const fit = {
    learningOutcomes: course.learningOutcomes,
    targetAudience: course.targetAudience,
    prerequisites: course.prerequisites,
    prerequisiteCourse: course.prerequisiteCourse,
  };
  const showFit = hasCourseFitContent(fit);
  const outcomesFirst = Boolean(course.learningOutcomes?.length);
  const overviewTitle = showFit ? (outcomesFirst ? 'สิ่งที่คุณจะได้เรียนรู้' : 'คอร์สนี้เหมาะกับคุณไหม') : 'รายละเอียดคอร์ส';
  // ADR 0022: sections an admin set up become chapters, and the "Workshop" ones the projects.
  const chapters = readCourseChapters(course.lessons);
  const sectioned = chapters.some((chapter) => chapter.sectionId);
  const workshops = chapters.filter((chapter) => chapter.isWorkshop);
  const curriculumDescription = [
    durationText,
    sectioned ? `แบ่งเป็น ${chapters.length} หมวด` : null,
    freePreviewCount > 0 ? `ดูฟรี ${freePreviewCount} บท` : null,
  ].filter(Boolean).join(' · ');
  const path = planCoursePath(catalog, course.slug);
  const bundle = pickCourseBundle(publishedBundles, course.slug);
  const covers = new Map(catalog.map((item) => [item.slug, item.thumbnailUrl]));
  const coversEveryCourse = Boolean(bundle && bundle.decisionFacts.evidence.courseCount >= catalog.length);
  // The founder teaches every course today; a course with no instructor in admin shows the founder (ADR 0022).
  const teacher = course.instructor && instructorName
    ? { founder: false, name: instructorName, avatarUrl: instructorAvatarUrl, line: course.instructor.headline }
    : { founder: true, name: `จารย์โอม · ${FOUNDER.name}`, avatarUrl: null, line: `ช่อง YouTube MilerDev ${FOUNDER.channelStats[0].value} ผู้ติดตาม` };
  const facts = [
    courseReady ? { key: 'lessons', icon: BookOpen, value: `${course.lessons.length} บท`, label: 'บทเรียนวิดีโอ' } : null,
    durationText ? { key: 'duration', icon: Clock, value: durationText, label: 'ความยาวรวม' } : null,
    freePreviewCount > 0
      ? { key: 'free', icon: CirclePlay, value: freePreviewsLeadTheCourse(course.lessons) ? `${freePreviewCount} บทแรก` : `${freePreviewCount} บท`, label: 'ดูฟรีก่อนซื้อ' }
      : null,
  ].filter((fact) => fact !== null);
  const factCount = facts.length + (verifiedReview ? 1 : 0);

  const courseSectionItems = [
    { id: 'course-overview', label: showFit ? (outcomesFirst ? 'สิ่งที่ได้เรียน' : 'เหมาะกับคุณไหม') : 'รายละเอียด' },
    ...(workshops.length > 0 ? [{ id: 'course-projects', label: 'โปรเจกต์' }] : []),
    { id: 'course-curriculum', label: 'บทเรียน', count: course.lessons.length },
    { id: 'course-instructor', label: 'ผู้สอน' },
    { id: 'course-reviews', label: 'รีวิว', count: verifiedReview?.count },
    { id: 'course-faq', label: 'คำถาม' },
  ];

  const courseJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.title,
    description: course.summary ?? (course.description ? getExcerpt(course.description, 160) : 'เรียนออนไลน์กับ MilerDev'),
    url: absoluteUrl(`/courses/${slug}`),
    inLanguage: 'th-TH',
    isAccessibleForFree: displayPrice === 0,
    ...(courseThumbnailUrl && { image: courseThumbnailUrl }),
    provider: {
      '@id': `${SITE_URL}/#organization`,
    },
    offers: {
      '@type': 'Offer',
      price: displayPrice,
      priceCurrency: 'THB',
      ...(decisionFacts.promotion.isActive && decisionFacts.promotion.endsAt && {
        priceValidUntil: decisionFacts.promotion.endsAt.slice(0, 10),
      }),
      availability: courseReady ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: absoluteUrl(`/courses/${slug}`),
    },
    ...(verifiedReview && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: Number(verifiedReview.average.toFixed(1)),
        reviewCount: verifiedReview.count,
        bestRating: 5,
        worstRating: 1,
      },
    }),
    hasCourseInstance: {
      '@type': 'CourseInstance',
      courseMode: 'online',
    },
  };
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'หน้าแรก',
        item: SITE_URL,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'คอร์สทั้งหมด',
        item: absoluteUrl('/courses'),
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: course.title,
        item: absoluteUrl(`/courses/${slug}`),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(courseJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }} />
      <Navbar promotion={promotion} />
      {saleEndsAt ? <PromotionEndRefresh endsAt={saleEndsAt} /> : null}

      <CourseDetailProvider>
          <MainContent className="min-h-screen overflow-x-clip bg-background text-foreground">
          <Suspense fallback={null}>
            <CoursePageNotices />
          </Suspense>

          {/* The opening is black behind the title and facts, and behind the cover on a phone, where it leads. The
              white purchase card crosses its lower edge from lg (docs/design/system.md, "Page Patterns"). */}
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-16">
              <DarkOpeningGround className="col-span-full row-span-2 row-start-1 lg:row-span-1 lg:row-start-1" />
              <header data-theme="dark" className="col-start-1 row-start-2 flex min-w-0 flex-col items-start gap-6 pt-6 pb-8 text-navy-foreground lg:row-start-1 lg:py-10">
                <NavigationBreadcrumbs
                  className="hidden sm:block"
                  items={[
                    { href: '/', label: 'หน้าแรก' },
                    { href: '/courses', label: 'คอร์สทั้งหมด' },
                    { label: course.title },
                  ]}
                />

                <h1 className="max-w-3xl text-h1 font-semibold text-balance">{course.title}</h1>
                {lead && (
                  <p className="-mt-2 max-w-2xl text-lead text-navy-muted-foreground text-pretty">{lead}</p>
                )}
                {course.tags.length > 0 ? (
                  <ul aria-label="หัวข้อของคอร์ส" className="-mt-2 flex flex-wrap gap-2">
                    {course.tags.map((tag) => (
                      <li key={tag.id}>
                        <Badge asChild variant="outline" className="h-auto min-h-11 bg-transparent px-3.5 text-sm font-medium sm:min-h-9 sm:px-3 sm:text-caption">
                          <Link
                            href={`/courses?tag=${encodeURIComponent(tag.slug)}`}
                            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-navy"
                          >
                            {displayTopicName(tag.name)}
                          </Link>
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {factCount > 0 && (
                  <ul
                    aria-label="ข้อมูลประกอบการตัดสินใจ"
                    className={cn('grid w-full gap-px overflow-hidden rounded-2xl border bg-border', FACT_GRID_COLUMNS[factCount])}
                  >
                    {facts.map(({ key, icon: Icon, value, label }) => (
                      <li key={key} className="flex flex-col gap-0.5 bg-navy-raised px-4 py-4 sm:px-5">
                        <Icon className="mb-1.5 size-[1.125rem] text-link" aria-hidden="true" />
                        <strong className="font-heading text-xl font-semibold tabular-nums">{value}</strong>
                        <span className="text-sm text-navy-muted-foreground">{label}</span>
                      </li>
                    ))}
                    {verifiedReview && (
                      <li className="bg-navy-raised">
                        <a href="#course-reviews" className="flex h-full flex-col gap-0.5 px-4 py-4 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5">
                          <span className="mb-1.5 flex gap-0.5" aria-hidden="true">
                            {[1, 2, 3, 4, 5].map((star) => {
                              const filled = star <= Math.round(verifiedReview.average);
                              return (
                                <Star
                                  key={star}
                                  className={cn('size-4', filled ? 'fill-current text-star' : 'text-muted-foreground/50')}
                                  fill={filled ? 'currentColor' : 'none'}
                                />
                              );
                            })}
                          </span>
                          <strong className="font-heading text-xl font-semibold tabular-nums">{verifiedReview.average.toFixed(1)}</strong>
                          <span className="text-sm text-navy-muted-foreground">จาก {verifiedReview.count} รีวิวที่ยืนยันแล้ว</span>
                        </a>
                      </li>
                    )}
                  </ul>
                )}

                <a href="#course-instructor" className="inline-flex items-center gap-3.5 rounded-full pr-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-navy">
                  {(() => {
                    if (teacher.founder) {
                      return <Image src={FOUNDER.photo} alt="" width={48} height={48} className="size-12 shrink-0 rounded-full object-cover object-[50%_30%]" />;
                    }
                    return (
                      <CourseCoverImage
                        cover={resolveCoverImage(teacher.avatarUrl)}
                        fallback={<span className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary font-bold text-secondary-foreground" aria-hidden="true">{teacher.name.charAt(0)}</span>}
                        alt=""
                        width={48}
                        height={48}
                        sizes="48px"
                        className="size-12 shrink-0 rounded-full object-cover"
                      />
                    );
                  })()}
                  <span className="grid text-sm leading-snug text-navy-muted-foreground">
                    <span>สอนโดย <strong className="font-semibold text-foreground wrap-anywhere">{teacher.name}</strong></span>
                    {teacher.line ? <span>{teacher.line}</span> : null}
                  </span>
                </a>
              </header>

              {/* Keep display: contents on a plain layout wrapper so the <aside> landmark always retains its box. */}
              <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:py-10">
                <Card className="gap-0 border-0 py-0 ring-1 ring-navy-border max-lg:contents lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:shadow-[var(--academy-shadow-card)]">
                  <div className="relative col-start-1 row-start-1 mt-5 overflow-hidden rounded-2xl bg-navy-raised max-lg:ring-1 max-lg:ring-navy-border sm:mt-8 lg:mt-0 lg:shrink-0 lg:rounded-none">
                    <ViewTransition name={courseCoverTransitionName(course.slug)} share="morph" default="none">
                      <CourseCoverImage
                        cover={cover}
                        fallback={(
                          <div className="aspect-video overflow-hidden">
                            <CourseArtwork
                              title={course.title}
                              slug={course.slug}
                              tags={course.tags}
                              reserveBottomCorner={Boolean(signedPreviewVideoUrl)}
                            />
                          </div>
                        )}
                        alt={course.title}
                        width={1200}
                        height={675}
                        // The purchase card is 24rem wide from lg; below lg the cover spans the page.
                        sizes="(min-width: 1024px) 24rem, (min-width: 640px) calc(100vw - 4rem), calc(100vw - 2.5rem)"
                        // The cover is the largest image in the first view, so it should not wait to be lazy-loaded.
                        loading="eager"
                        fetchPriority="high"
                        className="aspect-video w-full object-cover"
                      />
                    </ViewTransition>
                    {signedPreviewVideoUrl && (
                      <CoursePreviewVideo
                        courseSlug={course.slug}
                        previewVideoUrl={signedPreviewVideoUrl}
                      />
                    )}
                  </div>
                  <aside aria-label="ตัวอย่างและการลงทะเบียนเรียน" className="max-lg:space-y-3 max-lg:pt-8 lg:shrink-0">
                    <CardContent id="course-action" className="scroll-mt-28 rounded-2xl bg-card p-6 max-lg:border lg:rounded-none">
                      <CourseDetailClient
                        courseId={course.id}
                        courseSlug={course.slug}
                        decisionFacts={decisionFacts}
                        previewLessonHref={firstPreviewLesson ? `/courses/${course.slug}/learn/${firstPreviewLesson.id}` : null}
                        renderMode="button"
                      />
                    </CardContent>
                    {bundle ? (
                      <CoursePurchaseUpsellGate>
                        <CourseBundleUpsell bundle={bundle} covers={covers} coversEveryCourse={coversEveryCourse} className="max-lg:rounded-2xl max-lg:border lg:border-t" />
                      </CoursePurchaseUpsellGate>
                    ) : null}
                  </aside>
                </Card>
              </div>

              <div className="mt-10 min-w-0 lg:col-start-1 lg:row-start-2 lg:mt-0">
                <CourseSectionNav items={courseSectionItems} />
                {showFit ? (
                  <CourseDetailSection id="course-overview" title={overviewTitle}>
                    <CourseFit content={fit} />
                    {course.description ? (
                      <Accordion type="single" collapsible className="mt-5 rounded-xl border bg-card">
                        <AccordionItem value="course-description">
                        <AccordionTrigger className="min-h-11 px-6 py-4 text-sm font-semibold hover:no-underline">อ่านคำอธิบายคอร์สฉบับเต็ม</AccordionTrigger>
                        <AccordionContent className="px-6 pb-5">
                          <div className="rich-content text-sm leading-8 [&_h2]:text-xl [&_h3]:text-lg [&_p]:leading-8 [&_li]:leading-8" dangerouslySetInnerHTML={{ __html: getSanitizedRichContentCached(course.description) }} />
                        </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    ) : null}
                  </CourseDetailSection>
                ) : (
                  <CourseDetailSection id="course-overview" title={overviewTitle}>
                    {course.description ? (
                      <div className="rich-content text-base leading-8 [&_h2]:text-xl [&_h3]:text-lg [&_p]:leading-8 [&_li]:leading-8" dangerouslySetInnerHTML={{ __html: getSanitizedRichContentCached(course.description) }} />
                    ) : (
                      <Empty className="border p-6">
                        <EmptyHeader>
                          <EmptyTitle>กำลังเตรียมรายละเอียดคอร์ส</EmptyTitle>
                          <EmptyDescription>คอร์สนี้ยังไม่มีรายละเอียดเพิ่มเติม</EmptyDescription>
                        </EmptyHeader>
                      </Empty>
                    )}
                  </CourseDetailSection>
                )}

                {workshops.length > 0 && (
                  <CourseDetailSection id="course-projects" eyebrow="ลงมือทำจริง" title={`${workshops.length} โปรเจกต์ที่คุณจะสร้างเอง`} className="border-t">
                    <CourseProjects workshops={workshops} />
                  </CourseDetailSection>
                )}
                <CourseDetailSection
                  id="course-curriculum"
                  title={courseReady ? `บทเรียนทั้งหมด ${course.lessons.length} บท` : 'บทเรียนทั้งหมด'}
                  description={curriculumDescription || undefined}
                  className="border-t"
                >
                  <CourseDetailClient courseId={course.id} courseSlug={course.slug} decisionFacts={decisionFacts} lessons={course.lessons} />
                </CourseDetailSection>
                <CourseDetailSection id="course-instructor" title="ผู้สอน" className="border-t">
                  {course.instructor && instructorName
                    ? <CourseInstructorCard instructor={{ ...course.instructor, name: instructorName, avatarUrl: instructorAvatarUrl }} />
                    : <FounderInstructorCard />}
                </CourseDetailSection>
                <CourseDetailSection id="course-reviews" title="ผู้เรียนพูดถึงคอร์สนี้" className="border-t">
                  <Suspense fallback={<div role="status" aria-label="กำลังโหลดรีวิว"><Skeleton className="h-32 w-full" /></div>}>
                    <CourseReviews courseSlug={course.slug} initialStats={course.reviewStats} />
                  </Suspense>
                </CourseDetailSection>
                <CourseDetailSection id="course-faq" title="คำถามก่อนซื้อ" className="border-t">
                  <CourseFAQ items={COURSE_FAQ_ITEMS} />
                </CourseDetailSection>
              </div>
            </div>
          </div>

          <CoursePathSection path={path} bundle={bundle} covers={covers} publishedCount={catalog.length} />
          </MainContent>
        <Footer />
        <CourseDetailClient courseId={course.id} courseSlug={course.slug} decisionFacts={decisionFacts} renderMode="mobile-bar" />
      </CourseDetailProvider>
    </>
  );
}
