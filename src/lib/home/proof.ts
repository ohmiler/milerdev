// Real evidence Home may show: verified reviews, and whether any published course has a practice quiz.
import { and, asc, avg, count, desc, eq, gte, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { courses, lessonQuizQuestions, lessons, reviews, users } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import { HOME_LEARNING_PATH_SLUGS } from '@/lib/home/course-plan';

export interface HomeReview {
  id: string;
  rating: number;
  comment: string;
  reviewerName: string;
  courseTitle: string;
  courseSlug: string;
}

/** A review Home could show, with the learner who wrote it so one learner is shown only once. */
export interface HomeReviewCandidate extends HomeReview {
  reviewerKey: string;
}

/** Every verified, visible review of a published course: the sum of what the course pages show. */
export interface HomeReviewSummary {
  averageRating: number;
  reviewCount: number;
}

const HOME_REVIEW_LIMIT = 3;
const HOME_REVIEW_MIN_RATING = 4;
// Enough candidates to find different learners and courses; the catalog is small.
const HOME_REVIEW_CANDIDATE_LIMIT = 60;
// Home and the sale page quote a review as a learner's experience. A question to the instructor, or a word
// or two, says too little to stand alone there; the course page still shows every review.
const MIN_TESTIMONIAL_LENGTH = 40;
const ENDS_AS_QUESTION = /(?:[?？]|ไหม|มั้ย|มั๊ย|หรือเปล่า|รึเปล่า)\s*(?:ครับ|คับ|คะ|ค่ะ|ค๊ะ|นะ)?\s*[?？]*\s*$/;

/** True for a comment that tells an experience: long enough to quote, and not ending as a question. */
export function readsAsTestimonial(comment: string): boolean {
  const text = comment.trim();
  return [...text].length >= MIN_TESTIMONIAL_LENGTH && !ENDS_AS_QUESTION.test(text);
}

/**
 * Picks Home's reviews from `candidates`, which must already be best first. Each learner appears once,
 * and the reviews spread across courses: one per course per round, starting with the course a newcomer
 * takes first (`preferredCourseSlugs`, in path order), then the other courses by their best review.
 */
export function pickHomeReviews<T extends { reviewerKey: string; courseSlug: string }>(
  candidates: readonly T[],
  preferredCourseSlugs: readonly string[],
  limit: number = HOME_REVIEW_LIMIT,
): T[] {
  const byCourse = new Map<string, T[]>();
  for (const candidate of candidates) {
    const queue = byCourse.get(candidate.courseSlug);
    if (queue) queue.push(candidate);
    else byCourse.set(candidate.courseSlug, [candidate]);
  }

  // Map keys keep first-seen order, which is each course's best review; the stable sort keeps that order
  // for every course outside the path.
  const rank = (slug: string) => {
    const index = preferredCourseSlugs.indexOf(slug);
    return index === -1 ? preferredCourseSlugs.length : index;
  };
  const courseOrder = [...byCourse.keys()].sort((left, right) => rank(left) - rank(right));

  const picked: T[] = [];
  const shownReviewers = new Set<string>();
  let pickedThisRound = true;
  while (picked.length < limit && pickedThisRound) {
    pickedThisRound = false;
    for (const slug of courseOrder) {
      if (picked.length >= limit) break;
      const queue = byCourse.get(slug)!;
      const index = queue.findIndex((candidate) => !shownReviewers.has(candidate.reviewerKey));
      if (index === -1) continue;
      const [next] = queue.splice(index, 1);
      shownReviewers.add(next.reviewerKey);
      picked.push(next);
      pickedThisRound = true;
    }
  }
  return picked;
}

/**
 * Every review for Home's carousel (ADR 0021, amended), never the same learner twice in a row when that can
 * be avoided: the learner with the most reviews left goes next, unless they were just shown. Ties keep
 * Home's order, one per learner across courses first, so the row opens the way the three-review pick does.
 */
export function orderCarouselReviews<T extends { reviewerKey: string; courseSlug: string }>(
  candidates: readonly T[],
  preferredCourseSlugs: readonly string[],
): T[] {
  const first = pickHomeReviews(candidates, preferredCourseSlugs, Number.POSITIVE_INFINITY);
  const picked = new Set(first);
  const queue = [...first, ...candidates.filter((candidate) => !picked.has(candidate))];
  const left = new Map<string, number>();
  for (const candidate of queue) left.set(candidate.reviewerKey, (left.get(candidate.reviewerKey) ?? 0) + 1);

  const ordered: T[] = [];
  while (queue.length > 0) {
    const last = ordered.at(-1)?.reviewerKey;
    let next = -1;
    queue.forEach((candidate, index) => {
      if (candidate.reviewerKey === last) return;
      if (next === -1 || left.get(candidate.reviewerKey)! > left.get(queue[next].reviewerKey)!) next = index;
    });
    const [chosen] = queue.splice(next === -1 ? 0 : next, 1);
    left.set(chosen.reviewerKey, left.get(chosen.reviewerKey)! - 1);
    ordered.push(chosen);
  }
  return ordered;
}

/**
 * The best reviews that the course page already shows publicly: verified, not hidden, with a written
 * comment that reads as a testimonial, on a published course. Named the same way the course page names them.
 */
async function readHomeReviewCandidates(): Promise<HomeReviewCandidate[]> {
  const rows = await db
    .select({
      id: reviews.id,
      userId: reviews.userId,
      rating: reviews.rating,
      comment: reviews.comment,
      displayName: reviews.displayName,
      userName: users.name,
      courseTitle: courses.title,
      courseSlug: courses.slug,
    })
    .from(reviews)
    .innerJoin(courses, eq(reviews.courseId, courses.id))
    .leftJoin(users, eq(reviews.userId, users.id))
    .where(and(
      eq(reviews.isVerified, true),
      eq(reviews.isHidden, false),
      eq(courses.status, 'published'),
      gte(reviews.rating, HOME_REVIEW_MIN_RATING),
      sql`trim(coalesce(${reviews.comment}, '')) <> ''`,
    ))
    .orderBy(desc(reviews.rating), desc(reviews.createdAt), asc(reviews.id))
    .limit(HOME_REVIEW_CANDIDATE_LIMIT);

  return rows
    .map((row): HomeReviewCandidate => {
      const reviewerName = row.displayName || row.userName || 'ผู้ใช้';
      return {
        id: row.id,
        rating: row.rating,
        comment: (row.comment ?? '').trim(),
        reviewerName,
        courseTitle: row.courseTitle,
        courseSlug: row.courseSlug,
        // A review without an account is told apart by the name it shows.
        reviewerKey: row.userId ? `user:${row.userId}` : `name:${reviewerName.trim().toLowerCase()}`,
      };
    })
    .filter((candidate) => readsAsTestimonial(candidate.comment));
}

const toHomeReview = (candidate: HomeReviewCandidate): HomeReview => ({
  id: candidate.id,
  rating: candidate.rating,
  comment: candidate.comment,
  reviewerName: candidate.reviewerName,
  courseTitle: candidate.courseTitle,
  courseSlug: candidate.courseSlug,
});

/** Three reviews, one per learner across courses, for the sale page. */
export async function getHomeReviews(): Promise<HomeReview[]> {
  try {
    return pickHomeReviews(await readHomeReviewCandidates(), HOME_LEARNING_PATH_SLUGS).map(toHomeReview);
  } catch (error) {
    logError(error, { action: 'home.reviews.load_failed' });
    return [];
  }
}

/** Every quotable review, in carousel order, for Home. */
export async function getHomeReviewCarousel(): Promise<HomeReview[]> {
  try {
    return orderCarouselReviews(await readHomeReviewCandidates(), HOME_LEARNING_PATH_SLUGS).map(toHomeReview);
  } catch (error) {
    logError(error, { action: 'home.reviews.carousel_load_failed' });
    return [];
  }
}

/** The average and count across published courses, counted the way each course page counts its own. */
export async function getHomeReviewSummary(): Promise<HomeReviewSummary | null> {
  try {
    const [row] = await db
      .select({ averageRating: avg(reviews.rating), reviewCount: count() })
      .from(reviews)
      .innerJoin(courses, eq(reviews.courseId, courses.id))
      .where(and(
        eq(reviews.isVerified, true),
        eq(reviews.isHidden, false),
        eq(courses.status, 'published'),
      ));

    const reviewCount = Number(row?.reviewCount ?? 0);
    const averageRating = Number(row?.averageRating ?? 0);
    if (!Number.isFinite(reviewCount) || reviewCount < 1) return null;
    if (!Number.isFinite(averageRating) || averageRating < 1 || averageRating > 5) return null;
    return { averageRating, reviewCount };
  } catch (error) {
    logError(error, { action: 'home.review_summary.load_failed' });
    return null;
  }
}

/** Home only mentions practice quizzes once a learner could actually meet one. */
export async function hasPublishedLessonQuiz(): Promise<boolean> {
  try {
    const [row] = await db
      .select({ id: lessonQuizQuestions.id })
      .from(lessonQuizQuestions)
      .innerJoin(lessons, eq(lessonQuizQuestions.lessonId, lessons.id))
      .innerJoin(courses, eq(lessons.courseId, courses.id))
      .where(eq(courses.status, 'published'))
      .limit(1);
    return Boolean(row);
  } catch (error) {
    logError(error, { action: 'home.quiz_presence.load_failed' });
    return false;
  }
}
