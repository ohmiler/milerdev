import type { Metadata } from 'next';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import MainContent from '@/components/layout/MainContent';

// Cache public Home HTML in Cloudflare KV ISR (revalidated on admin course/bundle/tag/review edits).
export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
  },
};

import Image from 'next/image';
import Link from 'next/link';
import { PlayCircle } from 'lucide-react';
import { and, avg, count, desc, eq, sql } from 'drizzle-orm';

import { HOME_FAQ_ITEMS } from '@/app/faq/faq-data';
import { YouTubeIcon } from '@/components/content/SocialIcons';
import HomeBundleOffer from '@/components/home/HomeBundleOffer';
import HomeContinueLearningSlot, { HomeContinueLearningProvider } from '@/components/home/HomeContinueLearningSlot';
import HomeCourseCard from '@/components/home/HomeCourseCard';
import HomeCourseRow from '@/components/home/HomeCourseRow';
import HomeFAQ from '@/components/home/HomeFAQ';
import HomeHeroActions, { HOME_HERO_ACTIONS_ID } from '@/components/home/HomeHeroActions';
import HomeLessonPreview from '@/components/home/HomeLessonPreview';
import HomePartners from '@/components/home/HomePartners';
import HomeReviews from '@/components/home/HomeReviews';
import HomeSponsor from '@/components/home/HomeSponsor';
import StudioProofSection from '@/components/home/StudioProofSection';
import Footer from '@/components/layout/Footer';
import MobileActionBar from '@/components/layout/MobileActionBar';
import Navbar from '@/components/layout/Navbar';
import SectionHeader from '@/components/layout/SectionHeader';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import { HOME_HERO_PHOTO } from '@/lib/content/founder';
import { db } from '@/lib/db';
import { courses, courseTags, lessons, reviews, tags, users } from '@/lib/db/schema';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { describePathOrder, planHomeCourses } from '@/lib/home/course-plan';
import { pickFeaturedLesson } from '@/lib/home/course-showcase';
import { getPublishedHomeFreePreviewLessons, selectHomeFreeLessonPreview } from '@/lib/home/free-lesson';
import { pickHomeBundle } from '@/lib/home/bundle-offer';
import { describeHomeCatalog } from '@/lib/home/catalog-facts';
import { getPublishedBundles } from '@/lib/bundles/published-bundles';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { displayTopicName } from '@/lib/courses/topic-name';
import { getHomeReviewCarousel, getHomeReviewSummary } from '@/lib/home/proof';
import { logError } from '@/lib/error-handler';
import { cn } from '@/lib/utils';

// The catalog is small; this cap only guards against an unexpectedly large one.
const PUBLISHED_COURSE_LIMIT = 24;
// A card shows at most two of a course's own learning outcomes when Home has no sentence for it.
const CARD_OUTCOMES = 2;

function FinalCtaFreeLessonButton({ href }: { href: string }) {
  return (
    <Button asChild size="hero" variant="inverseOutline">
      <Link href={href}>
        <PlayCircle data-icon="inline-start" aria-hidden="true" />
        ดูบทเรียนแรกฟรี
      </Link>
    </Button>
  );
}

async function getPublishedCourses() {
  const lessonStatsSq = db
    .select({
      courseId: lessons.courseId,
      lessonCount: sql<number>`COUNT(*)`.as('lesson_count'),
      totalDurationSeconds: sql<number>`COALESCE(SUM(${lessons.videoDuration}), 0)`.as('total_duration_seconds'),
      freePreviewCount: sql<number>`COALESCE(SUM(CASE WHEN ${lessons.isFreePreview} = 1 THEN 1 ELSE 0 END), 0)`.as('free_preview_count'),
    })
    .from(lessons)
    .groupBy(lessons.courseId)
    .as('lesson_stats');
  const reviewStatsSq = db
    .select({
      courseId: reviews.courseId,
      averageRating: avg(reviews.rating).as('average_rating'),
      reviewCount: count().as('review_count'),
    })
    .from(reviews)
    .where(and(eq(reviews.isHidden, false), eq(reviews.isVerified, true)))
    .groupBy(reviews.courseId)
    .as('review_stats');

  const [rows, courseTagRows] = await Promise.all([
    db
      .select({
        id: courses.id,
        title: courses.title,
        slug: courses.slug,
        summary: courses.summary,
        description: courses.description,
        thumbnailUrl: courses.thumbnailUrl,
        learningOutcomes: courses.learningOutcomes,
        price: courses.price,
        promoPrice: courses.promoPrice,
        promoStartsAt: courses.promoStartsAt,
        promoEndsAt: courses.promoEndsAt,
        status: courses.status,
        createdAt: courses.createdAt,
        updatedAt: courses.updatedAt,
        instructorName: users.name,
        lessonCount: sql<number>`COALESCE(${lessonStatsSq.lessonCount}, 0)`.as('lesson_count'),
        totalDurationSeconds: sql<number>`COALESCE(${lessonStatsSq.totalDurationSeconds}, 0)`.as('total_duration_seconds'),
        freePreviewCount: sql<number>`COALESCE(${lessonStatsSq.freePreviewCount}, 0)`.as('free_preview_count'),
        averageRating: reviewStatsSq.averageRating,
        reviewCount: sql<number>`COALESCE(${reviewStatsSq.reviewCount}, 0)`.as('review_count'),
      })
      .from(courses)
      .leftJoin(users, eq(courses.instructorId, users.id))
      .leftJoin(lessonStatsSq, eq(courses.id, lessonStatsSq.courseId))
      .leftJoin(reviewStatsSq, eq(courses.id, reviewStatsSq.courseId))
      .where(eq(courses.status, 'published'))
      .orderBy(desc(courses.createdAt))
      .limit(PUBLISHED_COURSE_LIMIT),
    db
      .select({
        courseId: courseTags.courseId,
        id: tags.id,
        name: tags.name,
        slug: tags.slug,
      })
      .from(courseTags)
      .innerJoin(tags, eq(courseTags.tagId, tags.id))
      .innerJoin(courses, eq(courseTags.courseId, courses.id))
      .where(eq(courses.status, 'published')),
  ]);

  const tagsByCourse = new Map<string, Array<{ id: string; name: string; slug: string }>>();
  for (const tag of courseTagRows) {
    const existingTags = tagsByCourse.get(tag.courseId) ?? [];
    existingTags.push({ id: tag.id, name: displayTopicName(tag.name), slug: tag.slug });
    tagsByCourse.set(tag.courseId, existingTags);
  }

  const now = new Date();
  return rows.map((row) => {
    const lessonCount = Number(row.lessonCount) || 0;
    const totalDurationSeconds = Number(row.totalDurationSeconds) || 0;
    const freePreviewCount = Number(row.freePreviewCount) || 0;
    const reviewCount = Number(row.reviewCount) || 0;
    const outcomes = Array.isArray(row.learningOutcomes)
      ? row.learningOutcomes.filter((outcome): outcome is string => typeof outcome === 'string' && outcome.trim() !== '').slice(0, CARD_OUTCOMES)
      : [];

    return {
      ...row,
      description: row.summary ?? row.description,
      freePreviewCount,
      outcomes,
      decisionFacts: deriveCourseDecisionFacts({
        slug: row.slug,
        regularPrice: row.price,
        promotion: row.promoPrice === null
          ? null
          : {
              price: row.promoPrice,
              startsAt: row.promoStartsAt,
              endsAt: row.promoEndsAt,
            },
        lessonCount,
        knownDurationSeconds: totalDurationSeconds,
        freePreviewCount,
        instructor: row.instructorName ? { name: row.instructorName } : null,
        verifiedReview: reviewCount > 0
          ? { average: Number(row.averageRating) || 0, count: reviewCount }
          : null,
      }, { now }),
      tags: tagsByCourse.get(row.id) ?? [],
    };
  });
}

const PATH_GRID_COLUMNS: Record<number, string> = {
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-2',
};

export default async function HomePage() {
  const now = new Date();
  const isBuildPhase = process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD;
  const [publishedCourses, freePreviewLessons, reviews, reviewSummary, promotion, publishedBundles] = await Promise.all([
    getPublishedCourses().catch((error) => {
      // Allow static prerender during `next build` when no runtime DB is attached,
      // but propagate runtime D1 failures so ISR serves the last good cached HTML
      // instead of caching an empty storefront for 1 hour.
      if (isBuildPhase) return [];
      logError(error, { action: 'home.courses_load_failed' });
      throw error;
    }),
    getPublishedHomeFreePreviewLessons().catch((error) => {
      if (!isBuildPhase) logError(error, { action: 'home.free_lessons_load_failed' });
      return [];
    }),
    getHomeReviewCarousel().catch((error) => {
      if (!isBuildPhase) logError(error, { action: 'home.reviews_load_failed' });
      return [];
    }),
    getHomeReviewSummary().catch((error) => {
      if (!isBuildPhase) logError(error, { action: 'home.review_summary_load_failed' });
      return null;
    }),
    getSitePromotion(now).catch((error) => {
      if (!isBuildPhase) logError(error, { action: 'home.promotion_load_failed' });
      return null;
    }),
    getPublishedBundles(now).catch((error) => {
      if (!isBuildPhase) logError(error, { action: 'home.bundles_load_failed' });
      return [];
    }),
  ]);
  const bundleOffer = pickHomeBundle(publishedBundles);
  const coursePlan = planHomeCourses(publishedCourses);
  const catalog = describeHomeCatalog(publishedCourses.map((course) => course.decisionFacts));
  // The free lessons come from the course a newcomer starts with, then from any other published course.
  const lessonPreview = selectHomeFreeLessonPreview(
    coursePlan.mode === 'path' ? [...coursePlan.steps, ...publishedCourses] : publishedCourses,
    freePreviewLessons,
  );
  const firstFreeLessonHref = lessonPreview?.lessons[0]?.href ?? null;
  const featuredLessonHref = lessonPreview ? pickFeaturedLesson(lessonPreview.lessons).href : null;
  const firstFreeLessonByCourse = new Map<string, string>();
  for (const row of freePreviewLessons) {
    if (!firstFreeLessonByCourse.has(row.courseId)) {
      firstFreeLessonByCourse.set(row.courseId, row.id);
    }
  }
  // Courses outside the path that the bundle on offer already holds are shown there instead.
  const bundledSlugs = new Set(bundleOffer?.decisionFacts.courses.map((course) => course.slug) ?? []);
  const cardCourses = coursePlan.mode === 'path' ? coursePlan.steps : coursePlan.courses;
  const extras = coursePlan.mode === 'path' ? coursePlan.extras.filter((course) => !bundledSlugs.has(course.slug)) : [];
  const everyCardHasFreeLesson = cardCourses.every((course) => firstFreeLessonByCourse.has(course.id));
  const promotionLine = promotion
    ? `${promotion.label}${promotion.endsAt ? ` ถึง ${formatPromotionEnd(promotion.endsAt)}` : ''}`
    : null;

  return (
    <>
      <Navbar promotion={promotion} />

      <MainContent className="overflow-x-clip bg-background text-foreground">
        <HomeContinueLearningProvider>
        {/* ADR 0021, 0028: the founder facing the camera beside the offer on white, still, with the channel's numbers. */}
        <section
          data-home-section="hero"
          className="bg-background text-foreground"
          aria-labelledby="home-hero-title"
        >
          <div className="container grid items-center gap-4.5 pt-4 pb-9 md:grid-cols-[minmax(0,1fr)_40%] md:gap-8 md:pt-6 md:pb-13 xl:grid-cols-[minmax(0,1fr)_31.25rem] xl:gap-16 xl:pb-15">
            {/* The cut-out stands on the panel's bottom edge: head and shoulders on a phone, to the waist beside the text. */}
            <div className="relative h-59 overflow-hidden rounded-3xl bg-portrait md:order-last md:h-110 xl:h-145">
              <Image
                src={HOME_HERO_PHOTO.src}
                alt={HOME_HERO_PHOTO.alt}
                width={HOME_HERO_PHOTO.width}
                height={HOME_HERO_PHOTO.height}
                preload
                fetchPriority="high"
                sizes="(min-width: 1280px) 492px, (min-width: 768px) 374px, 290px"
                className="absolute -bottom-31 left-1/2 h-auto w-72.5 max-w-none -translate-x-1/2 md:-bottom-6.5 md:w-93.5 xl:w-123"
              />
            </div>
            <div className="flex min-w-0 flex-col items-start">
              <p className="mb-1 flex items-center gap-2.5 font-medium text-muted-foreground md:mb-2.5">
                <span className="text-destructive [&_svg]:size-5"><YouTubeIcon /></span>
                จารย์โอม ช่อง YouTube MilerDev
              </p>
              {/* Each line is a phrase that never breaks mid-way: Thai has no spaces between words to wrap on.
                  On the narrowest phones the first line keeps "เรียนเขียนโค้ด" intact and only wraps before "& AI". */}
              <h1 id="home-hero-title" className="text-hero font-bold">
                <span className="block md:whitespace-nowrap">
                  <span className="whitespace-nowrap">เรียนเขียนโค้ด</span>{' '}
                  <span className="whitespace-nowrap">&amp;&nbsp;AI</span>
                </span>{' '}
                <span className="block text-link">กับจารย์โอม</span>
              </h1>
              <p className="mt-2 max-w-xl text-lead text-pretty text-muted-foreground md:mt-4.5 xl:text-xl xl:leading-9">
                คอร์สเรียนที่จะพาคุณเรียนรู้จากพื้นฐานทีละขั้น เข้าใจหลักการ จนถึงสามารถเอาไปต่อยอดใช้งานได้จริง
              </p>

              <HomeHeroActions
                forVisitor={true}
                freeLessonHref={featuredLessonHref}
                onSale={promotion !== null}
                rating={reviewSummary}
              />
            </div>
          </div>
        </section>

        <HomeContinueLearningSlot />
        </HomeContinueLearningProvider>

        <HomePartners />

        <section
          id="home-courses"
          data-home-section="courses"
          className="bg-muted py-16 sm:py-20 lg:py-24"
          aria-labelledby="home-courses-title"
        >
          <div className="container">
            <SectionHeader
              id="home-courses-title"
              size="section"
              title={coursePlan.mode === 'path' ? 'ยังไม่มีพื้นฐาน เริ่มตามลำดับนี้' : 'เลือกจากเนื้อหา ราคา และบททดลองจริง'}
              description={coursePlan.mode === 'path'
                ? everyCardHasFreeLesson
                  ? 'เรียงจากพื้นฐานไปสู่งานจริง ทุกคอร์สมีบทเรียนให้ดูฟรีก่อนซื้อ'
                  : 'เรียงจากพื้นฐานไปสู่งานจริง'
                : undefined}
              action={coursePlan.publishedCount > 0 ? (
                <Button asChild variant="link" className="px-0 text-base">
                  <Link href="/courses">ดูคอร์สทั้งหมด {coursePlan.publishedCount} คอร์ส</Link>
                </Button>
              ) : undefined}
            />

            {coursePlan.mode === 'path' ? (
              <ol
                data-count={coursePlan.steps.length}
                className={cn('mt-6 grid gap-4 sm:mt-9 xl:gap-6.5', PATH_GRID_COLUMNS[Math.min(coursePlan.steps.length, 4)])}
              >
                {coursePlan.steps.map((course, index) => {
                  const freeLessonId = firstFreeLessonByCourse.get(course.id);
                  return (
                    <li key={course.id}>
                      <HomeCourseCard
                        title={course.title}
                        slug={course.slug}
                        description={course.description}
                        thumbnailUrl={course.thumbnailUrl}
                        decisionFacts={course.decisionFacts}
                        tags={course.tags}
                        outcomes={course.outcomes}
                        eyebrow={describePathOrder(index > 0 ? coursePlan.steps[index - 1].title : null)}
                        freeLessonHref={freeLessonId ? `/courses/${course.slug}/learn/${freeLessonId}` : null}
                      />
                    </li>
                  );
                })}
              </ol>
            ) : coursePlan.courses.length > 0 ? (
              <ul
                data-count={coursePlan.courses.length}
                className={cn('mt-6 grid gap-4 sm:mt-9 xl:gap-6.5', PATH_GRID_COLUMNS[Math.min(Math.max(2, coursePlan.courses.length), 4)])}
              >
                {coursePlan.courses.map((course) => {
                  const freeLessonId = firstFreeLessonByCourse.get(course.id);
                  return (
                    <li key={course.id}>
                      <HomeCourseCard
                        title={course.title}
                        slug={course.slug}
                        description={course.description}
                        thumbnailUrl={course.thumbnailUrl}
                        decisionFacts={course.decisionFacts}
                        tags={course.tags}
                        outcomes={course.outcomes}
                        freeLessonHref={freeLessonId ? `/courses/${course.slug}/learn/${freeLessonId}` : null}
                      />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty className="mt-10 border">
                <EmptyHeader>
                  <EmptyTitle>กำลังเตรียมคอร์สชุดถัดไป</EmptyTitle>
                  <EmptyDescription>
                    บอกหัวข้อที่คุณอยากเรียนได้ เรายินดีนำไปวางแผนเป็นเนื้อหาที่ใช้ได้จริง
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button asChild variant="outline">
                    <Link href="/contact">เสนอหัวข้อที่อยากเรียน</Link>
                  </Button>
                </EmptyContent>
              </Empty>
            )}

            {bundleOffer ? (
              <div className="mt-4 xl:mt-6.5">
                <HomeBundleOffer
                  bundle={bundleOffer}
                  covers={new Map(publishedCourses.map((course) => [course.slug, course.thumbnailUrl]))}
                  coversEveryCourse={bundleOffer.decisionFacts.evidence.courseCount >= coursePlan.publishedCount}
                  shownSlugs={new Set(cardCourses.map((course) => course.slug))}
                />
              </div>
            ) : null}

            {extras.length > 0 ? (
              <div className="mt-10">
                <h3 className="text-h3 font-semibold">คอร์สเสริม เรียนเมื่อพร้อม</h3>
                <ul className="mt-4 grid gap-4 md:grid-cols-2">
                  {extras.map((course) => (
                    <li key={course.id}>
                      <HomeCourseRow
                        title={course.title}
                        slug={course.slug}
                        thumbnailUrl={course.thumbnailUrl}
                        decisionFacts={course.decisionFacts}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>

        {lessonPreview ? <HomeLessonPreview preview={lessonPreview} /> : null}

        <StudioProofSection />

        {reviews.length > 0 ? <HomeReviews reviews={reviews} summary={reviewSummary} /> : null}

        <HomeSponsor flushTop={reviews.length > 0} />

        <section
          data-home-section="faq"
          className="bg-muted py-16 sm:py-20 lg:py-24"
          aria-labelledby="home-faq-title"
        >
          <div className="container grid items-start gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
            <div className="min-w-0">
              <SectionHeader
                id="home-faq-title"
                size="section"
                title="คำถามที่คนถามบ่อย"
              />
              <div className="mt-2 sm:mt-5"><HomeFAQ items={HOME_FAQ_ITEMS} /></div>
            </div>

            <div className="flex flex-col items-start gap-6.5 rounded-2xl bg-navy px-6 py-8 text-navy-foreground sm:rounded-3xl sm:px-11 sm:py-11 lg:sticky lg:top-24">
              <SectionHeader
                id="home-final-cta-title"
                size="panel"
                tone="inverse"
                title="เริ่มจากบทแรกวันนี้"
                description={bundleOffer
                  ? `ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรก หรือเรียนครบทั้งเส้นทางในราคา ${bundleOffer.decisionFacts.price.bundleFormatted}`
                  : 'ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรกที่ใช่'}
              />
              <div className="grid w-full gap-3">
                <Button asChild size="hero" variant="hero">
                  <Link href="/courses">{promotion ? 'ดูคอร์สลดราคา' : 'ดูคอร์สทั้งหมด'}</Link>
                </Button>
                {firstFreeLessonHref ? (
                  <FinalCtaFreeLessonButton href={firstFreeLessonHref} />
                ) : null}
              </div>
            </div>
          </div>
        </section>
      </MainContent>

      <Footer />
      {promotionLine && catalog.lowestPriceFormatted ? (
        <MobileActionBar
          targetId="home-courses"
          summary={`เริ่มที่ ${catalog.lowestPriceFormatted}`}
          hint={promotionLine}
          actionLabel="ดูคอร์สลดราคา"
          href="/courses"
          hiddenFrom="md"
          quietWhileVisibleId={HOME_HERO_ACTIONS_ID}
        />
      ) : null}
    </>
  );
}
