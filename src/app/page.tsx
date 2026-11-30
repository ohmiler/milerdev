import MainContent from '@/components/layout/MainContent';
export const dynamic = 'force-dynamic';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Rocket } from 'lucide-react';
import { desc, eq, inArray, sql } from 'drizzle-orm';

import { HOME_FAQ_ITEMS } from '@/app/faq/faq-data';
import CourseCard from '@/components/course/CourseCard';
import ContinueLearningBar from '@/components/home/ContinueLearningBar';
import HomeAnimations from '@/components/home/HomeAnimations';
import HomeBundleOffer from '@/components/home/HomeBundleOffer';
import HomeHeroActions from '@/components/home/HomeHeroActions';
import HomeCourseRow from '@/components/home/HomeCourseRow';
import HomeFAQ from '@/components/home/HomeFAQ';
import HomeReviews from '@/components/home/HomeReviews';
import StudioProofSection from '@/components/home/StudioProofSection';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import PromotionCountdown from '@/components/promotion/PromotionCountdown';
import { Badge } from '@/components/ui/badge';
import SectionHeader from '@/components/layout/SectionHeader';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import { FOUNDER } from '@/lib/content/founder';
import { db } from '@/lib/db';
import { courses, courseTags, lessons, tags, users } from '@/lib/db/schema';
import { deriveCourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { getHomeContinueLearning } from '@/lib/home/continue-learning';
import { describePathStep, planHomeCourses } from '@/lib/home/course-plan';
import { getHomeFreeLessonHref } from '@/lib/home/free-lesson';
import { pickHomeBundle } from '@/lib/home/bundle-offer';
import { getPublishedBundles } from '@/lib/bundles/published-bundles';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { getHomeReviews, getHomeReviewSummary } from '@/lib/home/proof';
import { cn } from '@/lib/utils';

// The catalog is small; this cap only guards against an unexpectedly large one.
const PUBLISHED_COURSE_LIMIT = 24;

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

    return {
      ...row,
      freePreviewCount,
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

// The video count in the title comes from the founder facts, so Home and About never disagree.
const FOUNDER_VIDEO_COUNT = FOUNDER.channelStats[1].value.replace('+', '');

const PATH_GRID_COLUMNS: Record<number, string> = {
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
};

export default async function HomePage() {
  const now = new Date();
  const [publishedCourses, reviews, reviewSummary, continueLearning, promotion, publishedBundles] = await Promise.all([
    getPublishedCourses(),
    getHomeReviews(),
    getHomeReviewSummary(),
    getHomeContinueLearning(),
    getSitePromotion(now),
    getPublishedBundles(now),
  ]);
  const bundleOffer = pickHomeBundle(publishedBundles);
  // A learner with a course in progress gets the continue bar; the visitor prompts below are not for them.
  const forVisitor = !continueLearning;
  const coursePlan = planHomeCourses(publishedCourses);
  // The free lesson comes from the course a newcomer starts with, then from any other published course.
  const freeLessonHref = forVisitor
    ? await getHomeFreeLessonHref(coursePlan.mode === 'path' ? [...coursePlan.steps, ...publishedCourses] : publishedCourses)
    : null;

  return (
    <>
      <Navbar promotion={promotion} />

      <MainContent className="overflow-hidden bg-background text-foreground">
        <HomeAnimations />
        {continueLearning ? <ContinueLearningBar learning={continueLearning} /> : null}
        <section
          data-home-section="hero"
          className="border-b bg-card"
          aria-labelledby="home-hero-title"
        >
          <div className="container grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-14 lg:py-16">
            <div className="flex max-w-2xl flex-col items-start gap-6" data-reveal>
              {promotion ? (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-medium">
                  <Badge variant="discount" className="h-7 px-3 text-sm">{promotion.label}</Badge>
                  {promotion.endsAt ? <span>ถึง {formatPromotionEnd(promotion.endsAt)}</span> : null}
                  {promotion.endsAt ? <PromotionCountdown endsAt={promotion.endsAt} precision="days" className="text-muted-foreground" /> : null}
                </p>
              ) : null}
              <p className="text-sm font-medium text-link">
                สอนโดย {FOUNDER.name} จากช่อง YouTube MilerDev
              </p>
              {/* Phrases never break mid-way: Thai has no spaces between words to wrap on. */}
              <h1 id="home-hero-title" className="text-display font-bold">
                <span className="block">เรียนเขียนโปรแกรม</span>{' '}
                <span className="block text-link">
                  <span className="inline-block">กับคนที่สอนมาแล้ว</span>{' '}
                  <span className="inline-block">กว่า {FOUNDER_VIDEO_COUNT} คลิป</span>
                </span>
              </h1>
              <p className="max-w-xl text-lead text-pretty text-muted-foreground">
                คอร์สของ MilerDev คือการจัดลำดับความรู้จากช่องให้เรียนต่อเนื่อง
                ตั้งแต่พื้นฐานจนสร้างงานได้จริง
              </p>

              <HomeHeroActions forVisitor={forVisitor} freeLessonHref={freeLessonHref} onSale={promotion !== null} />

              <dl className="flex w-full flex-wrap gap-x-10 gap-y-4 border-t pt-5">
                {FOUNDER.channelStats.map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse">
                    <dt className="text-sm text-muted-foreground">{stat.label}</dt>
                    <dd className="text-2xl font-bold leading-tight">{stat.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <figure className="relative m-0 min-w-0" data-reveal data-delay="90">
              <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-muted lg:aspect-[10/11]">
                <Image
                  src={FOUNDER.photo}
                  alt={`${FOUNDER.name} ผู้สอน MilerDev ในสตูดิโอถ่ายทำบทเรียน`}
                  fill
                  loading="eager"
                  fetchPriority="high"
                  sizes="(min-width: 1024px) 520px, 100vw"
                  className="object-cover object-[50%_20%]"
                />
              </div>
              <figcaption className="absolute inset-x-4 bottom-4 rounded-2xl bg-card px-4 py-3 shadow-md">
                <span className="block font-semibold">{FOUNDER.name}</span>
                <span className="block text-sm text-muted-foreground">{FOUNDER.role}</span>
              </figcaption>
            </figure>
          </div>
        </section>

        <section
          id="home-courses"
          data-home-section="courses"
          className="border-b bg-background py-16 sm:py-20 lg:py-24"
          aria-labelledby="home-courses-title"
        >
          <div className="container">
            <div data-reveal>
              <SectionHeader
                id="home-courses-title"
                eyebrow={coursePlan.mode === 'path' ? 'เส้นทางแนะนำ' : 'คอร์สล่าสุดจาก MilerDev'}
                title={coursePlan.mode === 'path' ? 'ยังไม่มีพื้นฐาน เริ่มตามลำดับนี้' : 'เลือกจากเนื้อหา ราคา และบททดลองจริง'}
                description={coursePlan.mode === 'path'
                  ? 'เรียงจากพื้นฐานไปสู่งานจริง กดดูเนื้อหา ราคา และบทเรียนทดลองของแต่ละคอร์สก่อนตัดสินใจ'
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
            </div>

            {coursePlan.mode === 'path' ? (
              <>
                <ol
                  data-count={coursePlan.steps.length}
                  className={cn('mt-10 grid gap-5 sm:grid-cols-2', PATH_GRID_COLUMNS[Math.min(coursePlan.steps.length, 4)])}
                >
                  {coursePlan.steps.map((course, index) => (
                    <li key={course.id} data-reveal data-delay={String(index * 45)}>
                      <CourseCard
                        id={course.id}
                        title={course.title}
                        slug={course.slug}
                        description={course.description}
                        thumbnailUrl={course.thumbnailUrl}
                        decisionFacts={course.decisionFacts}
                        tags={course.tags}
                        eyebrow={describePathStep(index, index > 0 ? coursePlan.steps[index - 1].title : null)}
                      />
                    </li>
                  ))}
                </ol>

                {coursePlan.extras.length > 0 ? (
                  <div className="mt-10" data-reveal>
                    <h3 className="text-h3 font-semibold">คอร์สเสริม เรียนเมื่อพร้อม</h3>
                    <ul className="mt-4 grid gap-4 md:grid-cols-2">
                      {coursePlan.extras.map((course) => (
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
              </>
            ) : coursePlan.courses.length > 0 ? (
              <ul
                data-count={coursePlan.courses.length}
                className={cn('mt-10 grid gap-5 sm:grid-cols-2', PATH_GRID_COLUMNS[Math.max(2, coursePlan.courses.length)])}
              >
                {coursePlan.courses.map((course, index) => (
                  <li key={course.id} data-reveal data-delay={String(index * 45)}>
                    <CourseCard
                      id={course.id}
                      title={course.title}
                      slug={course.slug}
                      description={course.description}
                      thumbnailUrl={course.thumbnailUrl}
                      decisionFacts={course.decisionFacts}
                      tags={course.tags}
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
              <div className="mt-10" data-reveal>
                <h3 className="text-h3 font-semibold">
                  {bundleOffer.decisionFacts.evidence.courseCount >= coursePlan.publishedCount
                    ? 'หรือเรียนครบทุกคอร์สในราคาเดียว'
                    : `หรือเรียน ${bundleOffer.decisionFacts.evidence.courseCount} คอร์สเป็นชุดในราคาเดียว`}
                </h3>
                <div className="mt-4">
                  <HomeBundleOffer
                    bundle={bundleOffer}
                    covers={new Map(publishedCourses.map((course) => [course.slug, course.thumbnailUrl]))}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {reviews.length > 0 ? <HomeReviews reviews={reviews} summary={reviewSummary} /> : null}

        <StudioProofSection />

        <section
          data-home-section="faq"
          className="bg-card py-16 sm:py-20 lg:py-24"
          aria-labelledby="home-faq-title"
        >
          <div className="container grid gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:items-start lg:gap-16">
            <div className="max-w-lg lg:sticky lg:top-28" data-reveal>
              <SectionHeader
                id="home-faq-title"
                eyebrow="คำถามก่อนเริ่มเรียน"
                title="ข้อมูลที่ควรรู้ก่อนเลือกคอร์ส"
                description="ตรวจพื้นฐาน ระยะเวลาการเข้าถึง ใบรับรอง และขั้นตอนชำระเงินให้ครบก่อนตัดสินใจ"
              />
              <Button asChild variant="link" className="mt-5 px-0">
                <Link href="/faq">
                  ดูคำถามทั้งหมด
                  <ArrowRight data-icon="inline-end" aria-hidden="true" />
                </Link>
              </Button>
            </div>
            <div data-reveal data-delay="80"><HomeFAQ items={HOME_FAQ_ITEMS} /></div>
          </div>
        </section>

        <section data-home-section="final-cta" className="bg-background py-16 sm:py-20 lg:py-24" aria-labelledby="home-final-cta-title">
          <div className="container">
            <div className="grid gap-8 rounded-2xl bg-navy px-6 py-10 text-background sm:px-10 sm:py-12 lg:grid-cols-[1fr_auto] lg:items-center lg:px-14 lg:py-14" data-reveal>
              <SectionHeader
                id="home-final-cta-title"
                tone="inverse"
                eyebrow={<><Rocket className="size-4" aria-hidden="true" />พร้อมเริ่มเส้นทางของคุณแล้วหรือยัง</>}
                title="เลือกคอร์สแรก แล้วเริ่มสร้างงานของคุณ"
                description="ดูเนื้อหา ราคา และบททดลองให้ครบก่อนตัดสินใจ หรือสร้างบัญชีฟรีเพื่อเตรียมพื้นที่เรียนไว้ก่อน"
              />
              <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
                <Button asChild size="lg">
                  <Link href="/courses">
                    ดูคอร์สทั้งหมด
                    <ArrowRight data-icon="inline-end" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="secondary"
                >
                  <Link href="/register">สมัครสมาชิกฟรี</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </MainContent>

      <Footer />
    </>
  );
}
