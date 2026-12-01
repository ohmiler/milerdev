import MainContent from '@/components/layout/MainContent';
export const dynamic = 'force-dynamic';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, PlayCircle } from 'lucide-react';
import { desc, eq, inArray, sql } from 'drizzle-orm';

import { HOME_FAQ_ITEMS } from '@/app/faq/faq-data';
import CourseCard from '@/components/course/CourseCard';
import ContinueLearningBar from '@/components/home/ContinueLearningBar';
import HomeBundleOffer from '@/components/home/HomeBundleOffer';
import HomeCourseRow from '@/components/home/HomeCourseRow';
import HomeFAQ from '@/components/home/HomeFAQ';
import HomeHeroActions from '@/components/home/HomeHeroActions';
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
import { FOUNDER, HOME_HERO_PHOTO } from '@/lib/content/founder';
import { db } from '@/lib/db';
import { courses, courseTags, lessons, tags, users } from '@/lib/db/schema';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { getHomeContinueLearning } from '@/lib/home/continue-learning';
import { describePathStep, planHomeCourses } from '@/lib/home/course-plan';
import { getHomeFreeLessonPreview } from '@/lib/home/free-lesson';
import { pickHomeBundle } from '@/lib/home/bundle-offer';
import { describeHomeCatalog } from '@/lib/home/catalog-facts';
import { getPublishedBundles } from '@/lib/bundles/published-bundles';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { getHomeReviewCarousel, getHomeReviewSummary } from '@/lib/home/proof';
import { cn } from '@/lib/utils';

// The catalog is small; this cap only guards against an unexpectedly large one.
const PUBLISHED_COURSE_LIMIT = 24;
// A path card shows at most two of the course's own learning outcomes.
const CARD_OUTCOMES = 2;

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

  const rows = await db
    .select({
      id: courses.id,
      title: courses.title,
      slug: courses.slug,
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
    })
    .from(courses)
    .leftJoin(users, eq(courses.instructorId, users.id))
    .leftJoin(lessonStatsSq, eq(courses.id, lessonStatsSq.courseId))
    .where(eq(courses.status, 'published'))
    .orderBy(desc(courses.createdAt))
    .limit(PUBLISHED_COURSE_LIMIT);

  const courseIds = rows.map((course) => course.id);
  const courseTagRows = courseIds.length > 0
    ? await db
        .select({
          courseId: courseTags.courseId,
          id: tags.id,
          name: tags.name,
          slug: tags.slug,
        })
        .from(courseTags)
        .innerJoin(tags, eq(courseTags.tagId, tags.id))
        .where(inArray(courseTags.courseId, courseIds))
    : [];

  const tagsByCourse = new Map<string, Array<{ id: string; name: string; slug: string }>>();
  for (const tag of courseTagRows) {
    const existingTags = tagsByCourse.get(tag.courseId) ?? [];
    existingTags.push({ id: tag.id, name: tag.name, slug: tag.slug });
    tagsByCourse.set(tag.courseId, existingTags);
  }

  const now = new Date();
  return rows.map((row) => {
    const lessonCount = Number(row.lessonCount) || 0;
    const totalDurationSeconds = Number(row.totalDurationSeconds) || 0;
    const freePreviewCount = Number(row.freePreviewCount) || 0;
    const outcomes = Array.isArray(row.learningOutcomes)
      ? row.learningOutcomes.filter((outcome): outcome is string => typeof outcome === 'string' && outcome.trim() !== '').slice(0, CARD_OUTCOMES)
      : [];

    return {
      ...row,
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
      }, { now }),
      tags: tagsByCourse.get(row.id) ?? [],
    };
  });
}

const PATH_GRID_COLUMNS: Record<number, string> = {
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
};

const darkOutline = 'border-background/40 bg-transparent text-background hover:border-background/70 hover:bg-background/10 hover:text-background';

export default async function HomePage() {
  const now = new Date();
  const [publishedCourses, reviews, reviewSummary, continueLearning, promotion, publishedBundles] = await Promise.all([
    getPublishedCourses(),
    getHomeReviewCarousel(),
    getHomeReviewSummary(),
    getHomeContinueLearning(),
    getSitePromotion(now),
    getPublishedBundles(now),
  ]);
  const bundleOffer = pickHomeBundle(publishedBundles);
  // A learner with a course in progress gets the continue bar; the visitor prompts below are not for them.
  const forVisitor = !continueLearning;
  const coursePlan = planHomeCourses(publishedCourses);
  const catalog = describeHomeCatalog(publishedCourses.map((course) => course.decisionFacts));
  // The free lessons come from the course a newcomer starts with, then from any other published course.
  const lessonPreview = await getHomeFreeLessonPreview(
    coursePlan.mode === 'path' ? [...coursePlan.steps, ...publishedCourses] : publishedCourses,
  );
  const freeLessonHref = forVisitor ? lessonPreview?.lessons[0]?.href ?? null : null;
  // Courses outside the path that the bundle on offer already holds are shown there instead.
  const bundledSlugs = new Set(bundleOffer?.decisionFacts.courses.map((course) => course.slug) ?? []);
  const extras = coursePlan.mode === 'path' ? coursePlan.extras.filter((course) => !bundledSlugs.has(course.slug)) : [];
  const promotionLine = promotion
    ? `${promotion.label}${promotion.endsAt ? ` ถึง ${formatPromotionEnd(promotion.endsAt)}` : ''}`
    : null;

  const lead = [
    `คอร์สภาษาไทย ${catalog.courseCount} คอร์ส ${catalog.lessonCount.toLocaleString('th-TH')} บทเรียน เรียนตามลำดับจากพื้นฐานไปจนสร้างเว็บได้เอง`,
    catalog.freePreviewEach > 0
      ? `ดูบทเรียนทดลอง ${catalog.freePreviewEach} บทของทุกคอร์สได้ฟรีก่อนตัดสินใจ`
      : lessonPreview ? 'ดูบทเรียนทดลองได้ฟรีก่อนตัดสินใจ' : null,
  ].filter(Boolean).join(' ');

  return (
    <>
      <Navbar promotion={promotion} />

      <MainContent className="overflow-hidden bg-background text-foreground">
        {continueLearning ? <ContinueLearningBar learning={continueLearning} /> : null}

        {/* ADR 0021: the founder on stage beside the offer on white, still, the photo running to the window's edge. */}
        <section
          data-home-section="hero"
          className="relative border-b bg-background text-foreground"
          aria-labelledby="home-hero-title"
        >
          <div className="relative h-56 sm:h-80 lg:absolute lg:inset-y-0 lg:right-0 lg:h-auto lg:w-[46%]">
            <Image
              src={HOME_HERO_PHOTO.src}
              alt={HOME_HERO_PHOTO.alt}
              fill
              loading="eager"
              fetchPriority="high"
              sizes="(min-width: 1024px) 46vw, 100vw"
              className="object-cover object-[38%_40%]"
            />
          </div>
          <div className="container">
            <div className="flex flex-col items-start justify-center gap-7 py-10 sm:py-14 lg:min-h-[calc(100svh-8rem)] lg:max-w-[50%] lg:py-20 lg:pr-12">
              <p className="flex items-center gap-3 text-sm text-muted-foreground">
                <Image
                  src={FOUNDER.photo}
                  alt=""
                  width={72}
                  height={72}
                  sizes="36px"
                  className="size-9 shrink-0 rounded-full object-cover object-[50%_25%] ring-2 ring-border"
                />
                <span>จารย์โอม · {FOUNDER.name} · ช่อง YouTube MilerDev {FOUNDER.channelStats[0].value} ผู้ติดตาม</span>
              </p>
              {/* Phrases never break mid-way: Thai has no spaces between words to wrap on. */}
              <h1 id="home-hero-title" className="text-display font-bold">
                <span className="block">เรียนเขียนเว็บตั้งแต่ศูนย์</span>{' '}
                <span className="block text-link">จนสร้างเว็บได้จริง</span>
              </h1>
              <p className="max-w-xl text-lead text-pretty text-muted-foreground">{lead}</p>

              <HomeHeroActions
                forVisitor={forVisitor}
                freeLessonHref={freeLessonHref}
                onSale={promotion !== null}
                rating={reviewSummary}
              />
            </div>
          </div>
        </section>

        <HomePartners />

        <section
          id="home-courses"
          data-home-section="courses"
          className="border-b bg-muted/40 py-16 sm:py-20 lg:py-24"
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
                {coursePlan.steps.map((course, index) => (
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
                    />
                  </li>
                ))}
              </ol>
            ) : coursePlan.courses.length > 0 ? (
              <ul
                data-count={coursePlan.courses.length}
                className={cn('mt-10 grid gap-5 sm:grid-cols-2', PATH_GRID_COLUMNS[Math.max(2, coursePlan.courses.length)])}
              >
                {coursePlan.courses.map((course) => (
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
                    />
                  </li>
                ))}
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
          className="bg-muted/40 py-16 sm:py-20 lg:py-24"
          aria-labelledby="home-faq-title"
        >
          <div className="container grid items-start gap-10 lg:grid-cols-2 lg:gap-12">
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

            <div className="flex flex-col items-start gap-6 rounded-2xl bg-navy px-6 py-10 text-background sm:px-10 sm:py-12">
              {promotionLine ? <Badge variant="discount">{promotionLine}</Badge> : null}
              <SectionHeader
                id="home-final-cta-title"
                tone="inverse"
                title="เริ่มจากบทแรกวันนี้"
                description={bundleOffer
                  ? `ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรก หรือเรียนครบทั้งเส้นทางในราคา ${bundleOffer.decisionFacts.price.bundleFormatted}`
                  : 'ดูบทเรียนฟรีก่อน แล้วค่อยเลือกคอร์สแรกที่ใช่'}
              />
              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                <Button asChild size="lg" variant="hero">
                  <Link href="/courses">
                    {promotion ? 'ดูคอร์สลดราคา' : 'ดูคอร์สทั้งหมด'}
                    <ArrowRight data-icon="inline-end" aria-hidden="true" />
                  </Link>
                </Button>
                {freeLessonHref ? (
                  <Button asChild size="lg" variant="outline" className={darkOutline}>
                    <Link href={freeLessonHref}>
                      <PlayCircle data-icon="inline-start" aria-hidden="true" />
                      ดูบทเรียนแรกฟรี
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {forVisitor && promotionLine && catalog.lowestPriceFormatted ? (
          <MobileActionBar
            targetId="home-courses"
            summary={`เริ่มที่ ${catalog.lowestPriceFormatted}`}
            hint={promotionLine}
            actionLabel="ดูคอร์สลดราคา"
            href="/courses"
            hiddenFrom="md"
          />
        ) : null}
      </MainContent>

      <Footer />
    </>
  );
}
