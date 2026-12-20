import 'server-only';

import { sql, type SQL } from 'drizzle-orm';
import { courses } from '@/lib/db/schema';

/**
 * Effective course price as a SQLite numeric expression (in THB).
 *
 * `courses.price` and `courses.promo_price` are stored as decimal `TEXT` strings.
 * Comparing a text `CASE` expression directly against numeric `0` fails on SQLite
 * (`'0' = 0` is false and `'0' > 0` is true because TEXT > INTEGER), and sorting
 * without `CAST` orders lexicographically (`'1000' < '590'`).
 */
export function effectiveCoursePriceSql(now: Date): SQL<number> {
  const nowMs = now.getTime();
  return sql<number>`CAST(CASE
    WHEN ${courses.promoPrice} IS NOT NULL
      AND TRIM(${courses.promoPrice}) != ''
      AND (${courses.promoStartsAt} IS NULL OR ${courses.promoStartsAt} <= ${nowMs})
      AND (${courses.promoEndsAt} IS NULL OR ${courses.promoEndsAt} >= ${nowMs})
    THEN ${courses.promoPrice}
    ELSE ${courses.price}
  END AS REAL)`;
}

/** Escape `%`, `_`, and `\` for SQLite `LIKE ... ESCAPE '\'`. */
export function escapeSqlLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
