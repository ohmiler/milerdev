import { sql, type AnyColumn, type SQL } from 'drizzle-orm';

/**
 * Database driver compatibility helpers shared across MySQL (`mysql2`),
 * Cloudflare D1 (`drizzle-orm/d1`), and local SQLite (`better-sqlite3`).
 */

/**
 * Format a timestamp column as `YYYY-MM` in Thailand time (UTC+7, +25200s) for monthly report grouping.
 * Centralized here so SQLite/D1 monthly buckets align with `Asia/Bangkok` boundaries instead of UTC.
 */
export function monthBucketSql(column: AnyColumn): SQL<string> {
  return sql<string>`strftime('%Y-%m', ${column} / 1000 + 25200, 'unixepoch')`;
}

/**
 * Escape `%`, `_`, and `\` for SQLite/D1 `LIKE ... ESCAPE '\'` predicates.
 * SQLite has no default escape character, so callers must pair this with `ESCAPE '\'`.
 */
export function escapeSqlLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** Substring match (`%query%`) with explicit SQLite `ESCAPE '\'`. */
export function likeContainsSql(column: AnyColumn, rawQuery: string): SQL {
  const pattern = `%${escapeSqlLike(rawQuery)}%`;
  return sql`${column} LIKE ${pattern} ESCAPE '\\'`;
}

/** Prefix match (`query%`) with explicit SQLite `ESCAPE '\'`. */
export function likePrefixSql(column: AnyColumn, rawQuery: string): SQL {
  const pattern = `${escapeSqlLike(rawQuery)}%`;
  return sql`${column} LIKE ${pattern} ESCAPE '\\'`;
}

/**
 * Extract the number of affected rows from a Drizzle UPDATE/DELETE result.
 *
 * Supported driver shapes:
 * - MySQL (`mysql2`): `[ResultSetHeader, ...]` or `{ affectedRows: number }`
 * - Cloudflare D1 (`drizzle-orm/d1`): `{ meta: { changes: number } }`
 * - `better-sqlite3`: `{ changes: number }`
 *
 * Returns `null` when the driver result does not expose a finite row count.
 */
export function getAffectedRows(result: unknown): number | null {
  const candidate = Array.isArray(result) ? result[0] : result;
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  if ('affectedRows' in candidate) {
    const count = Number((candidate as { affectedRows: unknown }).affectedRows);
    return Number.isFinite(count) ? count : null;
  }

  if ('meta' in candidate) {
    const meta = (candidate as { meta: unknown }).meta;
    if (meta && typeof meta === 'object' && 'changes' in meta) {
      const count = Number((meta as { changes: unknown }).changes);
      return Number.isFinite(count) ? count : null;
    }
  }

  if ('changes' in candidate) {
    const count = Number((candidate as { changes: unknown }).changes);
    return Number.isFinite(count) ? count : null;
  }

  return null;
}

/**
 * Same as {@link getAffectedRows}, returning `0` when the result shape
 * does not report a finite row count.
 */
export function getAffectedRowsOrZero(result: unknown): number {
  return getAffectedRows(result) ?? 0;
}
