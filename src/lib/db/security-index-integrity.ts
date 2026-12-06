export type QueryExecutor = {
    query: (sql: string) => Promise<[unknown, unknown]>;
};

export const PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL = `
SELECT COUNT(*) AS duplicate_group_count
FROM (
    SELECT 1
    FROM payments
    WHERE stripe_payment_id IS NOT NULL
    GROUP BY stripe_payment_id
    HAVING COUNT(*) > 1
) AS duplicate_groups
`.trim();

export const REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL = `
SELECT COUNT(*) AS duplicate_group_count
FROM (
    SELECT 1
    FROM reviews
    WHERE user_id IS NOT NULL AND course_id IS NOT NULL
    GROUP BY user_id, course_id
    HAVING COUNT(*) > 1
) AS duplicate_groups
`.trim();

export const CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL = `
SELECT COUNT(*) AS duplicate_group_count
FROM (
    SELECT 1
    FROM certificates
    WHERE user_id IS NOT NULL AND course_id IS NOT NULL
    GROUP BY user_id, course_id
    HAVING COUNT(*) > 1
) AS duplicate_groups
`.trim();

export type SecurityIndexDuplicateCounts = {
    paymentsStripePaymentId: number;
    reviewsUserCourse: number;
    certificatesUserCourse: number;
    totalDuplicateGroups: number;
};

function parseDuplicateGroupCount(rows: unknown, label: string): number {
    if (!Array.isArray(rows) || rows.length === 0) return 0;

    const firstRow = rows[0];
    const rawCount = firstRow && typeof firstRow === 'object'
        ? (firstRow as { duplicate_group_count?: unknown }).duplicate_group_count
        : undefined;

    if (
        (typeof rawCount !== 'number' && typeof rawCount !== 'string' && typeof rawCount !== 'bigint')
        || (typeof rawCount === 'string' && rawCount.trim() === '')
    ) {
        throw new Error(`Invalid duplicate group count for ${label}`);
    }

    const count = Number(rawCount);
    if (!Number.isSafeInteger(count) || count < 0) {
        throw new Error(`Invalid duplicate group count for ${label}`);
    }

    return count;
}

async function countDuplicateGroups(
    executor: QueryExecutor,
    sql: string,
    label: string,
): Promise<number> {
    const [rows] = await executor.query(sql);
    return parseDuplicateGroupCount(rows, label);
}

export async function countDuplicateSecurityIndexGroups(
    executor: QueryExecutor,
): Promise<SecurityIndexDuplicateCounts> {
    const paymentsStripePaymentId = await countDuplicateGroups(
        executor,
        PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL,
        'payments.stripe_payment_id',
    );
    const reviewsUserCourse = await countDuplicateGroups(
        executor,
        REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL,
        'reviews(user_id, course_id)',
    );
    const certificatesUserCourse = await countDuplicateGroups(
        executor,
        CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL,
        'certificates(user_id, course_id)',
    );

    return {
        paymentsStripePaymentId,
        reviewsUserCourse,
        certificatesUserCourse,
        totalDuplicateGroups:
            paymentsStripePaymentId + reviewsUserCourse + certificatesUserCourse,
    };
}

export function getSecurityIndexPreflightExitCode(
    counts: SecurityIndexDuplicateCounts,
): 0 | 2 {
    return counts.totalDuplicateGroups > 0 ? 2 : 0;
}

export function formatSecurityIndexPreflightReport(
    counts: SecurityIndexDuplicateCounts,
): string[] {
    return [
        `Duplicate groups for uq_payments_stripe_payment_id: ${counts.paymentsStripePaymentId}`,
        `Duplicate groups for uq_reviews_user_course: ${counts.reviewsUserCourse}`,
        `Duplicate groups for uq_certificates_user_course: ${counts.certificatesUserCourse}`,
        `Total security index duplicate groups: ${counts.totalDuplicateGroups}`,
    ];
}

export async function runSecurityIndexDuplicatePreflight(
    executor: QueryExecutor,
    log: (line: string) => void = console.log,
): Promise<{ counts: SecurityIndexDuplicateCounts; exitCode: 0 | 2 }> {
    const counts = await countDuplicateSecurityIndexGroups(executor);
    for (const line of formatSecurityIndexPreflightReport(counts)) {
        log(line);
    }

    return {
        counts,
        exitCode: getSecurityIndexPreflightExitCode(counts),
    };
}
