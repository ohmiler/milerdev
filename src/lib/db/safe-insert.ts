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

