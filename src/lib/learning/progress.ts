import 'server-only';

import { createId } from '@paralleldrive/cuid2';
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm';

import { ensureCompletedCertificate } from '@/lib/certificates/issuance';
import { db } from '@/lib/db';
import { getAffectedRows } from '@/lib/db/compat';
import {
  courses,
  enrollments,
  lessonProgress,
  lessons,
} from '@/lib/db/schema';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import { logError, logEvent } from '@/lib/error-handler';

export type LearningProgressUpdate = {
  userId: string;
  lessonId: string;
  watchTimeSeconds?: number;
  completed?: boolean;
};

export type LearningProgressUpdateResult =
  | { status: 'not_found' | 'forbidden' }
  | {
    status: 'saved';
    courseCompleted: boolean;
    courseId: string;
    enrollmentId: string | null;
  };

export function calculateCourseProgress(
  completedLessons: number,
  totalLessons: number,
): { progressPercent: number; courseCompleted: boolean } {
  if (totalLessons <= 0) {
    return { progressPercent: 0, courseCompleted: false };
  }

  const safeCompleted = Math.max(0, completedLessons);
  const courseCompleted = safeCompleted >= totalLessons;
  if (courseCompleted) {
    return { progressPercent: 100, courseCompleted: true };
  }

  const progressPercent = Math.min(99, Math.round((safeCompleted / totalLessons) * 100));
  return { progressPercent, courseCompleted: false };
}

export function derivePersistedLearningProgress(
  current: { completed: boolean; watchTimeSeconds: number },
  update: Pick<LearningProgressUpdate, 'completed' | 'watchTimeSeconds'>,
) {
  const completed = update.completed ?? current.completed;
  const watchTimeSeconds = update.watchTimeSeconds === undefined
    ? current.watchTimeSeconds
    : Math.max(current.watchTimeSeconds, update.watchTimeSeconds);

  return {
    completed,
    watchTimeSeconds,
    changed: completed !== current.completed || watchTimeSeconds !== current.watchTimeSeconds,
  };
}

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Recalculates `progressPercent` (and optionally sets `completedAt` when all remaining
 * lessons are complete) for every active enrollment of `courseId` inside an existing
 * lesson mutation transaction.
 */
export async function recalculateCourseEnrollments(
  tx: DatabaseTransaction,
  courseId: string,
  options: { markCompletedWhenFull: boolean },
): Promise<void> {
  const activeEnrollments = await tx
    .select({
      id: enrollments.id,
      userId: enrollments.userId,
      progressPercent: enrollments.progressPercent,
      completedAt: enrollments.completedAt,
    })
    .from(enrollments)
    .where(and(
      eq(enrollments.courseId, courseId),
      isNull(enrollments.revokedAt),
    ))
    .orderBy(asc(enrollments.id));

  if (activeEnrollments.length === 0) return;

  const [[totalRow], completedRows] = await Promise.all([
    tx
      .select({ totalLessons: count() })
      .from(lessons)
      .where(eq(lessons.courseId, courseId)),
    tx
      .select({
        userId: lessonProgress.userId,
        completedLessons: count(),
      })
      .from(lessonProgress)
      .innerJoin(lessons, eq(lessonProgress.lessonId, lessons.id))
      .where(and(
        eq(lessons.courseId, courseId),
        eq(lessonProgress.completed, true),
      ))
      .groupBy(lessonProgress.userId),
  ]);

  const totalLessons = Number(totalRow?.totalLessons ?? 0);
  const completedByUser = new Map(
    completedRows.map((row) => [row.userId, Number(row.completedLessons ?? 0)]),
  );
  const now = new Date();

  for (const enrollment of activeEnrollments) {
    const completedLessons = completedByUser.get(enrollment.userId) ?? 0;
    const { progressPercent, courseCompleted } = calculateCourseProgress(
      completedLessons,
      totalLessons,
    );
    const nextCompletedAt = options.markCompletedWhenFull && courseCompleted
      ? (enrollment.completedAt ?? now)
      : enrollment.completedAt;

    const currentProgress = enrollment.progressPercent ?? 0;
    const completedChanged = (enrollment.completedAt?.getTime() ?? null) !== (nextCompletedAt?.getTime() ?? null);
    if (currentProgress === progressPercent && !completedChanged) continue;

    await tx
      .update(enrollments)
      .set({
        progressPercent,
        ...(completedChanged ? { completedAt: nextCompletedAt } : {}),
      })
      .where(eq(enrollments.id, enrollment.id));
  }
}

export async function retryLearningProgressTransaction<T>(
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    return operation();
  }
}

export async function updateLearningProgress(
  input: LearningProgressUpdate,
): Promise<LearningProgressUpdateResult> {
  const result = await retryLearningProgressTransaction(async (): Promise<LearningProgressUpdateResult> => {
    const [lesson] = await db
      .select({
        id: lessons.id,
        courseId: lessons.courseId,
        isFreePreview: lessons.isFreePreview,
        courseStatus: courses.status,
      })
      .from(lessons)
      .innerJoin(courses, eq(lessons.courseId, courses.id))
      .where(eq(lessons.id, input.lessonId))
      .limit(1);
    if (!lesson) return { status: 'not_found' };

    const [enrollmentRow] = await db
      .select({
        id: enrollments.id,
        completedAt: enrollments.completedAt,
        revokedAt: enrollments.revokedAt,
      })
      .from(enrollments)
      .where(and(
        eq(enrollments.userId, input.userId),
        eq(enrollments.courseId, lesson.courseId),
      ))
      .limit(1);
    // A revoked enrollment gives no access; its row and progress stay only so an admin can restore them.
    const enrollment = enrollmentRow && !enrollmentRow.revokedAt ? enrollmentRow : undefined;
    // Without an enrollment, only a free preview of a published course may record progress.
    if (!enrollment && !(lesson.isFreePreview && lesson.courseStatus === 'published')) return { status: 'forbidden' };

    const [existingProgress] = await db
      .select({
        id: lessonProgress.id,
        completed: lessonProgress.completed,
        watchTimeSeconds: lessonProgress.watchTimeSeconds,
      })
      .from(lessonProgress)
      .where(and(
        eq(lessonProgress.userId, input.userId),
        eq(lessonProgress.lessonId, input.lessonId),
      ))
      .limit(1);

    const progressId = existingProgress?.id ?? createId();
    const wasCompleted = existingProgress?.completed === true;
    const {
      completed: nextCompleted,
      watchTimeSeconds: nextWatchTimeSeconds,
      changed: progressChanged,
    } = derivePersistedLearningProgress({
      completed: existingProgress?.completed ?? false,
      watchTimeSeconds: Number(existingProgress?.watchTimeSeconds ?? 0),
    }, input);

    const now = new Date();
    // Always merge watchTimeSeconds monotonically in SQL so concurrent pings cannot move progress backward.
    // For `completed`: mark-complete uses monotonic MAX(..., 1), explicit false preserves intentional
    // un-complete, and omitted `completed` (watch-time ping) leaves the persisted `completed` untouched.
    const monotonicWatchTime = sql<number>`MAX(COALESCE(${lessonProgress.watchTimeSeconds}, 0), ${nextWatchTimeSeconds})`;
    const completedUpdatePatch = input.completed === true
      ? { completed: sql<boolean>`MAX(COALESCE(${lessonProgress.completed}, 0), 1)` }
      : input.completed === false
        ? { completed: false }
        : {};

    if (existingProgress) {
      if (progressChanged) {
        await db.update(lessonProgress).set({
          watchTimeSeconds: monotonicWatchTime,
          ...completedUpdatePatch,
          lastWatchedAt: now,
        }).where(eq(lessonProgress.id, existingProgress.id));
      }
    } else {
      await db.insert(lessonProgress).values({
        id: progressId,
        userId: input.userId,
        lessonId: input.lessonId,
        watchTimeSeconds: nextWatchTimeSeconds,
        completed: nextCompleted,
        lastWatchedAt: now,
      }).onConflictDoUpdate({
        target: [lessonProgress.userId, lessonProgress.lessonId],
        set: {
          watchTimeSeconds: monotonicWatchTime,
          ...completedUpdatePatch,
          lastWatchedAt: now,
        },
      });
    }

    // Re-evaluate course completion when completion status changed OR when a completed lesson
    // belongs to an active enrollment still missing `completedAt` (heals stuck 100%/NULL state).
    const needsCompletionCheck =
      wasCompleted !== nextCompleted
      || (nextCompleted && !enrollment?.completedAt);

    if (!enrollment || !needsCompletionCheck) {
      return {
        status: 'saved',
        courseCompleted: false,
        courseId: lesson.courseId,
        enrollmentId: enrollment?.id ?? null,
      };
    }

    const [[{ totalLessons }], [{ completedLessons }]] = await Promise.all([
      db.select({ totalLessons: count() })
        .from(lessons)
        .where(eq(lessons.courseId, lesson.courseId)),
      db.select({ completedLessons: count() })
        .from(lessonProgress)
        .innerJoin(lessons, eq(lessonProgress.lessonId, lessons.id))
        .where(and(
          eq(lessonProgress.userId, input.userId),
          eq(lessons.courseId, lesson.courseId),
          eq(lessonProgress.completed, true),
        )),
    ]);
    const { progressPercent, courseCompleted } = calculateCourseProgress(
      completedLessons,
      totalLessons,
    );

    if (wasCompleted === nextCompleted && !courseCompleted) {
      return {
        status: 'saved',
        courseCompleted: false,
        courseId: lesson.courseId,
        enrollmentId: enrollment.id,
      };
    }

    const completedNowMs = Date.now();
    const enrollmentUpdate = await db.update(enrollments).set({
      progressPercent,
      completedAt: courseCompleted
        ? sql`COALESCE(${enrollments.completedAt}, ${completedNowMs})`
        : null,
    }).where(and(
      eq(enrollments.id, enrollment.id),
      isNull(enrollments.revokedAt),
    ));

    const enrollmentUpdated = getAffectedRows(enrollmentUpdate) !== 0;

    return {
      status: 'saved',
      courseCompleted: enrollmentUpdated && courseCompleted,
      courseId: lesson.courseId,
      enrollmentId: enrollment.id,
    };
  });

  if (result.status !== 'saved') return result;

  if (result.courseCompleted) {
    try {
      const certificate = await ensureCompletedCertificate(input.userId, result.courseId);
      if (certificate.kind === 'issued') logEvent('certificate.issued');
    } catch (error) {
      logError(error instanceof Error ? error : new Error(String(error)), {
        action: 'certificate.issue.failed',
      });
    }
  }

  return result;
}
