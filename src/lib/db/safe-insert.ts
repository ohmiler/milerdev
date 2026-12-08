import { db } from '@/lib/db';
import { enrollments } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import { createId } from '@paralleldrive/cuid2';

/**
 * Check if a database error is a duplicate key / unique constraint violation
 * across MySQL (`ER_DUP_ENTRY`) and SQLite / Cloudflare D1 (`SQLITE_CONSTRAINT_*`).
 */
export function isDuplicateKeyError(error: unknown): boolean {
    const seen = new Set<Error>();
    while (error instanceof Error && !seen.has(error)) {
        seen.add(error);
        // DrizzleQueryError's message contains SQL/params, not the driver error.
        // Inspect its cause so user-provided values cannot impersonate a duplicate.
        if (error.cause !== undefined) {
            error = error.cause;
            continue;
        }
        const msg = error.message || '';
        if ('code' in error && typeof error.code === 'string') {
            if (
                error.code === 'ER_DUP_ENTRY' ||
                error.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
                error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY'
            ) {
                return true;
            }
            if (error.code === 'SQLITE_CONSTRAINT') {
                return msg.includes('UNIQUE constraint') || msg.includes('PRIMARY KEY constraint');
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

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Insert an enrollment inside a transaction. Returns false when the learner is already enrolled;
 * a duplicate key rolls back only this statement, so the transaction can continue.
 */
export async function insertEnrollmentInTransaction(
    tx: DatabaseTransaction,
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
