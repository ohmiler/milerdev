import { inArray, lt, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { rateLimitBuckets } from '@/lib/db/schema';

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const EXPIRED_RETENTION_HOURS = 24;
const CLEANUP_BATCH_SIZE = 500;

let nextCleanupAt = 0;

export type ConsumeRateLimitBucketInput = {
    keyHash: string;
    windowMs: number;
};

export type RateLimitBucketState = {
    count: number;
    resetTime: number;
};

/**
 * Atomically increment or reset a rate-limit bucket in a single SQLite/D1
 * statement (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`), avoiding
 * interactive transactions and row locks.
 */
export async function consumeRateLimitBucket({
    keyHash,
    windowMs,
}: ConsumeRateLimitBucketInput): Promise<RateLimitBucketState> {
    const nowMs = Date.now();
    const nextResetMs = nowMs + windowMs;

    const [bucket] = await db
        .insert(rateLimitBuckets)
        .values({
            keyHash,
            count: 1,
            resetAt: new Date(nextResetMs),
        })
        .onConflictDoUpdate({
            target: rateLimitBuckets.keyHash,
            set: {
                count: sql`CASE WHEN ${rateLimitBuckets.resetAt} <= ${nowMs} THEN 1 ELSE ${rateLimitBuckets.count} + 1 END`,
                resetAt: sql`CASE WHEN ${rateLimitBuckets.resetAt} <= ${nowMs} THEN ${nextResetMs} ELSE ${rateLimitBuckets.resetAt} END`,
            },
        })
        .returning({
            count: rateLimitBuckets.count,
            resetAt: rateLimitBuckets.resetAt,
        });

    if (!bucket) {
        throw new Error('Rate limit bucket missing after atomic update');
    }

    return {
        count: bucket.count,
        resetTime: bucket.resetAt instanceof Date ? bucket.resetAt.getTime() : Number(bucket.resetAt),
    };
}

export async function cleanupExpiredRateLimitBuckets(): Promise<void> {
    const now = Date.now();
    if (now < nextCleanupAt) return;

    nextCleanupAt = now + CLEANUP_INTERVAL_MS;

    const cutoff = new Date(now - EXPIRED_RETENTION_HOURS * 60 * 60 * 1000);
    const expiredRows = await db
        .select({ keyHash: rateLimitBuckets.keyHash })
        .from(rateLimitBuckets)
        .where(lt(rateLimitBuckets.resetAt, cutoff))
        .limit(CLEANUP_BATCH_SIZE);

    if (expiredRows.length > 0) {
        await db
            .delete(rateLimitBuckets)
            .where(inArray(rateLimitBuckets.keyHash, expiredRows.map((row) => row.keyHash)));
    }
}
