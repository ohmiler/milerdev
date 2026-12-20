type DriverErrorLike = {
    cause?: unknown;
    code?: unknown;
    errcode?: unknown;
    message?: unknown;
};

function unwrapDatabaseError(error: unknown): DriverErrorLike | null {
    const seen = new Set<object>();
    let current: unknown = error;
    while (current && typeof current === 'object' && !seen.has(current)) {
        seen.add(current);
        const candidate = current as DriverErrorLike;
        // DrizzleQueryError's message contains SQL/params, not the driver error.
        // Inspect its cause so user-provided values cannot impersonate a duplicate.
        if (candidate.cause !== undefined) {
            current = candidate.cause;
            continue;
        }
        return candidate;
    }
    return null;
}

function isDriverDuplicateKey(candidate: DriverErrorLike | null): boolean {
    if (!candidate) return false;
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
            return (
                candidate.errcode === 2067 ||
                candidate.errcode === 1555 ||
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

/**
 * Check if a database error is a duplicate key / unique constraint violation
 * across MySQL (`ER_DUP_ENTRY`) and SQLite / Cloudflare D1 (`SQLITE_CONSTRAINT_*`).
 */
export function isDuplicateKeyError(error: unknown): boolean {
    return isDriverDuplicateKey(unwrapDatabaseError(error));
}

const STRIPE_EVENT_DUP_RE =
    /(?:UNIQUE|PRIMARY KEY) constraint failed:\s*stripe_events\.id\b|\bfor key '(?:[^']*\.)?(?:stripe_events\.PRIMARY|PRIMARY|stripe_events_id)'/i;

/**
 * Narrow duplicate-key check for `stripe_events.id` primary-key collisions only,
 * so unrelated unique-key violations (such as `payments.stripe_payment_id`) are
 * never misclassified as idempotent webhook replays.
 */
export function isStripeEventDuplicateError(error: unknown): boolean {
    const candidate = unwrapDatabaseError(error);
    if (!isDriverDuplicateKey(candidate)) return false;
    const msg = typeof candidate?.message === 'string' ? candidate.message : '';
    return STRIPE_EVENT_DUP_RE.test(msg);
}

const PROMPTPAY_TRANS_REF_DUP_RE =
    /UNIQUE constraint failed:\s*payments\.promptpay_trans_ref\b|\bfor key '(?:[^']*\.)?(?:uq_payments_promptpay_trans_ref|payments\.uq_payments_promptpay_trans_ref|promptpay_trans_ref)'/i;

/**
 * Narrow duplicate-key check for `payments.promptpay_trans_ref` unique-index collisions.
 */
export function isPromptPayTransRefDuplicateError(error: unknown): boolean {
    const candidate = unwrapDatabaseError(error);
    if (!isDriverDuplicateKey(candidate)) return false;
    const msg = typeof candidate?.message === 'string' ? candidate.message : '';
    return PROMPTPAY_TRANS_REF_DUP_RE.test(msg);
}

