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
import { ArrowRight, Check, PlayCircle } from 'lucide-react';
import { and, avg, count, desc, eq, sql } from 'drizzle-orm';

import { HOME_FAQ_ITEMS } from '@/app/faq/faq-data';
import { YouTubeIcon } from '@/components/content/SocialIcons';
import CourseCard from '@/components/course/CourseCard';
import HomeBundleOffer from '@/components/home/HomeBundleOffer';
import HomeContinueLearningSlot, { HomeContinueLearningProvider } from '@/components/home/HomeContinueLearningSlot';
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
import { Badge } from '@/components/ui/badge';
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
import { describePathStep, planHomeCourses } from '@/lib/home/course-plan';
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
// A path card shows at most two of the course's own learning outcomes.
const CARD_OUTCOMES = 2;

function FinalCtaFreeLessonButton({ href }: { href: string }) {
  return (
    <Button asChild size="lg" variant="inverseOutline">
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
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-2',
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
  const firstFreeLessonByCourse = new Map<string, string>();
  for (const row of freePreviewLessons) {
    if (!firstFreeLessonByCourse.has(row.courseId)) {
      firstFreeLessonByCourse.set(row.courseId, row.id);
    }
  }
  // Courses outside the path that the bundle on offer already holds are shown there instead.
  const bundledSlugs = new Set(bundleOffer?.decisionFacts.courses.map((course) => course.slug) ?? []);
  const extras = coursePlan.mode === 'path' ? coursePlan.extras.filter((course) => !bundledSlugs.has(course.slug)) : [];
  const promotionLine = promotion
    ? `${promotion.label}${promotion.endsAt ? ` ถึง ${formatPromotionEnd(promotion.endsAt)}` : ''}`
    : null;

  return (
    <>
      <Navbar promotion={promotion} />

      <MainContent className="overflow-x-clip bg-background text-foreground">
        <HomeContinueLearningProvider>
        {/* ADR 0021: the founder facing the camera beside the offer on white, still, with the channel's numbers. */}
        <section
          data-home-section="hero"
          className="border-b bg-background text-foreground [background-image:radial-gradient(ellipse_at_80%_0%,color-mix(in_srgb,var(--color-accent-soft)_70%,transparent),transparent_55%)]"
          aria-labelledby="home-hero-title"
        >
          <div className="container grid items-center gap-5 py-4 max-[360px]:gap-3.5 max-[360px]:py-3 sm:gap-8 sm:py-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16 lg:py-14 xl:grid-cols-[minmax(0,1fr)_30rem] xl:gap-22">
            <div className="relative aspect-[11/6] overflow-hidden rounded-2xl bg-muted shadow-[var(--academy-shadow-card)] ring-1 ring-border/70 max-[360px]:aspect-[2/1] sm:aspect-[2/1] lg:order-last lg:aspect-[24/29] lg:rounded-3xl">
              <Image
                src={HOME_HERO_PHOTO.src}
                alt={HOME_HERO_PHOTO.alt}
                fill
                priority
                loading="eager"
                fetchPriority="high"
                sizes="(min-width: 1280px) 30rem, (min-width: 1024px) 26rem, 100vw"
                className="object-cover object-[50%_22%] lg:object-[50%_40%]"
              />
            </div>
            <div className="flex min-w-0 flex-col items-start gap-3.5 sm:gap-4 lg:gap-6">
              <p className="flex items-center gap-2.5 text-sm font-medium text-muted-foreground">
                <span className="text-destructive"><YouTubeIcon /></span>
                จารย์โอม · ช่อง YouTube MilerDev
              </p>
              {/* Each line is a phrase that never breaks mid-way: Thai has no spaces between words to wrap on.
                  On the narrowest phones the first line keeps "เรียนเขียนโค้ด" intact and only wraps before "& AI". */}
              <h1 id="home-hero-title" className="text-hero font-bold">
                <span className="block lg:whitespace-nowrap">
                  <span className="whitespace-nowrap">เรียนเขียนโค้ด</span>{' '}
                  <span className="whitespace-nowrap">&amp;&nbsp;AI</span>
                </span>{' '}
                <span className="block text-link">กับจารย์โอม</span>
              </h1>
              <p className="max-w-xl text-lead text-pretty text-muted-foreground">
                คอร์สเรียนที่จะพาคุณเรียนรู้จากพื้นฐานทีละขั้น เข้าใจหลักการ จนถึงสามารถเอาไปต่อยอดใช้งานได้จริง
              </p>

              <HomeHeroActions
                forVisitor={true}
                freeLessonHref={firstFreeLessonHref}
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
          className="border-b bg-muted py-16 sm:py-20 lg:py-24"
          aria-labelledby="home-courses-title"
        >
          <div className="container">
            <SectionHeader
              id="home-courses-title"
              eyebrow={coursePlan.mode === 'path' ? `เส้นทางเรียน ${coursePlan.steps.length} ขั้น` : 'คอร์สล่าสุดจาก MilerDev'}
              title={coursePlan.mode === 'path' ? 'ยังไม่มีพื้นฐาน เริ่มตามลำดับนี้' : 'เลือกจากเนื้อหา ราคา และบททดลองจริง'}
              description={coursePlan.mode === 'path'
                ? 'เรียงจากพื้นฐานไปสู่งานจริง ทุกขั้นมีบทเรียนทดลองให้ดูฟรีก่อนซื้อ'
                : undefined}
              action={coursePlan.publishedCount > 0 ? (
                <Button asChild variant="outline">
                  <Link href="/courses">
                    ดูคอร์สทั้งหมด {coursePlan.publishedCount} คอร์ส
                    <ArrowRight data-icon="inline-end" aria-hidden="true" />
                  </Link>
                </Button>
              ) : undefined}
            />

            {coursePlan.mode === 'path' ? (
              <ol
                data-count={coursePlan.steps.length}
                className={cn('mt-10 grid gap-5 sm:grid-cols-2', PATH_GRID_COLUMNS[Math.min(coursePlan.steps.length, 4)])}
              >
                {coursePlan.steps.map((course, index) => {
                  const freeLessonId = firstFreeLessonByCourse.get(course.id);
                  return (
                    <li key={course.id}>
                      <CourseCard
                        id={course.id}
                        title={course.title}
                        slug={course.slug}
                        description={course.description}
                        thumbnailUrl={course.thumbnailUrl}
                        decisionFacts={course.decisionFacts}
                        tags={course.tags}
                        outcomes={course.outcomes}
                        eyebrow={describePathStep(index, index > 0 ? coursePlan.steps[index - 1].title : null)}
                        freeLessonHref={freeLessonId ? `/courses/${course.slug}/learn/${freeLessonId}` : null}
                      />
                    </li>
                  );
                })}
              </ol>
            ) : coursePlan.courses.length > 0 ? (
              <ul
                data-count={coursePlan.courses.length}
                className={cn('mt-10 grid gap-5 sm:grid-cols-2', PATH_GRID_COLUMNS[Math.max(2, coursePlan.courses.length)])}
              >
                {coursePlan.courses.map((course) => {
                  const freeLessonId = firstFreeLessonByCourse.get(course.id);
                  return (
                    <li key={course.id}>
                      <CourseCard
                        id={course.id}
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
              <div className="mt-10">
                <HomeBundleOffer
                  bundle={bundleOffer}
                  covers={new Map(publishedCourses.map((course) => [course.slug, course.thumbnailUrl]))}
                  coversEveryCourse={bundleOffer.decisionFacts.evidence.courseCount >= coursePlan.publishedCount}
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

        <StudioProofSection rating={reviewSummary} />

        {reviews.length > 0 ? <HomeReviews reviews={reviews} summary={reviewSummary} /> : null}

        <HomeSponsor flushTop={reviews.length > 0} />

        <section
          data-home-section="faq"
          className="bg-muted py-16 sm:py-20 lg:py-24"
          aria-labelledby="home-faq-title"
        >
          <div className="container grid items-start gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-12">
            <div className="min-w-0">
              <SectionHeader
                id="home-faq-title"
                eyebrow="ก่อนเริ่มเรียน"
                title="คำถามที่คนถามบ่อย"
              />
              <div className="mt-7"><HomeFAQ items={HOME_FAQ_ITEMS} /></div>
              <Button asChild variant="link" className="mt-4 px-0">
                <Link href="/faq">
                  ดูคำถามทั้งหมด
                  <ArrowRight data-icon="inline-end" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            <div className="flex flex-col items-start gap-6 rounded-2xl bg-navy px-6 py-9 text-navy-foreground shadow-[var(--academy-shadow-card)] [background-image:radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_18%,transparent),transparent_60%)] sm:px-9 sm:py-11 lg:sticky lg:top-24">
              {promotionLine ? <Badge variant="discount">{promotionLine}</Badge> : null}
              <SectionHeader
                id="home-final-cta-title"
                tone="inverse"
                title="เริ่มจากบทแรกวันนี้"
                description={bundleOffer
                  ? `ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรก หรือเรียนครบทั้งเส้นทางในราคา ${bundleOffer.decisionFacts.price.bundleFormatted}`
                  : 'ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรกที่ใช่'}
              />
              <ul className="grid w-full gap-2.5 border-y border-navy-border py-5 text-sm text-navy-muted-foreground">
                <li className="flex items-center gap-2.5">
                  <Check className="size-4 shrink-0 text-link-inverse" aria-hidden="true" />
                  ดูบทเรียนทดลองฟรีก่อนตัดสินใจ
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="size-4 shrink-0 text-link-inverse" aria-hidden="true" />
                  ชำระครั้งเดียว เรียนทบทวนได้ตลอดชีพ
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="size-4 shrink-0 text-link-inverse" aria-hidden="true" />
                  ออกใบรับรองที่ตรวจสอบได้เมื่อเรียนจบ
                </li>
              </ul>
              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                <Button asChild size="lg" variant="hero">
                  <Link href="/courses">
                    {promotion ? 'ดูคอร์สลดราคา' : 'ดูคอร์สทั้งหมด'}
                    <ArrowRight data-icon="inline-end" aria-hidden="true" />
                  </Link>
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
