import { db } from '@/lib/db';
import { enrollments } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import { createId } from '@paralleldrive/cuid2';

/**
 * Check if a database error is a duplicate key / unique constraint violation
 * across MySQL (`ER_DUP_ENTRY`) and SQLite / Cloudflare D1 (`SQLITE_CONSTRAINT_*`).
 */
export function isDuplicateKeyError(error: unknown): boolean {
    const seen = new Set<object>();
    let current: unknown = error;
    while (current && typeof current === 'object' && !seen.has(current)) {
        seen.add(current);
        const candidate = current as { cause?: unknown; code?: unknown; message?: unknown };
        // DrizzleQueryError's message contains SQL/params, not the driver error.
        // Inspect its cause so user-provided values cannot impersonate a duplicate.
        if (candidate.cause !== undefined) {
            current = candidate.cause;
            continue;
        }
        const msg = typeof candidate.message === 'string' ? candidate.message : '';
        if (typeof candidate.code === 'string') {
            if (
                candidate.code === 'ER_DUP_ENTRY' ||
                candidate.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
                candidate.code === 'SQLITE_CONSTRAINT_PRIMARYKEY'
            ) {
                return true;
            }
            if (candidate.code === 'SQLITE_CONSTRAINT' || candidate.code === 'ERR_SQLITE_ERROR') {
                const errcode = (candidate as { errcode?: unknown }).errcode;
                return (
                    errcode === 2067 ||
                    errcode === 1555 ||
                    msg.includes('UNIQUE constraint') ||
                    msg.includes('PRIMARY KEY constraint')
                );
            }
            return false;
        }
        return (
            msg.includes('Duplicate entry') ||
            msg.includes('ER_DUP_ENTRY') ||
            msg.includes('UNIQUE constraint') ||
            msg.includes('PRIMARY KEY constraint')
        );
    }
    return false;
}

/**
 * Safely insert an enrollment, handling concurrent duplicate attempts.
 * Returns { created: boolean, enrollment } — if duplicate, returns existing.
 */
export async function safeInsertEnrollment(userId: string, courseId: string): Promise<{
    created: boolean;
    enrollment: { id: string; userId: string; courseId: string };
}> {
    try {
        const enrollmentId = createId();
        await db.insert(enrollments).values({
            id: enrollmentId,
            userId,
            courseId,
        });
        return { created: true, enrollment: { id: enrollmentId, userId, courseId } };
    } catch (error) {
        if (isDuplicateKeyError(error)) {
            // Another request won the race — return existing enrollment
            const existing = await db.query.enrollments.findFirst({
                where: and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)),
            });
            if (existing) {
                return { created: false, enrollment: { id: existing.id, userId, courseId } };
            }
        }
        throw error; // Re-throw non-duplicate errors
    }
}

type DatabaseExecutor = typeof db;

/**
 * Insert an enrollment. Returns false when the learner is already enrolled.
 */
export async function insertEnrollmentInTransaction(
    tx: DatabaseExecutor,
    userId: string,
    courseId: string,
): Promise<boolean> {
    try {
        await tx.insert(enrollments).values({ id: createId(), userId, courseId });
        return true;
    } catch (error) {
        if (isDuplicateKeyError(error)) return false;
        throw error;
    }
}
