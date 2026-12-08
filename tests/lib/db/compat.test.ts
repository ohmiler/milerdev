import { describe, expect, it } from 'vitest';
import { getAffectedRows, getAffectedRowsOrZero } from '@/lib/db/compat';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';

describe('db compat helpers', () => {
  describe('getAffectedRows', () => {
    it('extracts affectedRows from mysql2 tuple and object shapes', () => {
      expect(getAffectedRows([{ affectedRows: 1 }])).toBe(1);
      expect(getAffectedRows([{ affectedRows: 0 }])).toBe(0);
      expect(getAffectedRows({ affectedRows: 3 })).toBe(3);
    });

    it('extracts meta.changes from Cloudflare D1 result shape', () => {
      expect(getAffectedRows({ success: true, meta: { changes: 1 } })).toBe(1);
      expect(getAffectedRows({ success: true, meta: { changes: 0 } })).toBe(0);
    });

    it('extracts changes from better-sqlite3 result shape', () => {
      expect(getAffectedRows({ changes: 2, lastInsertRowid: 0 })).toBe(2);
      expect(getAffectedRows({ changes: 0 })).toBe(0);
    });

    it('returns null for missing or non-finite counts', () => {
      expect(getAffectedRows(null)).toBeNull();
      expect(getAffectedRows(undefined)).toBeNull();
      expect(getAffectedRows({})).toBeNull();
      expect(getAffectedRows({ affectedRows: 'not-a-number' })).toBeNull();
      expect(getAffectedRows({ meta: { changes: Number.NaN } })).toBeNull();
      expect(getAffectedRows({ changes: Number.POSITIVE_INFINITY })).toBeNull();
    });
  });

  describe('getAffectedRowsOrZero', () => {
    it('returns 0 when the driver result has no finite row count', () => {
      expect(getAffectedRowsOrZero(null)).toBe(0);
      expect(getAffectedRowsOrZero({})).toBe(0);
      expect(getAffectedRowsOrZero({ meta: { changes: 2 } })).toBe(2);
    });
  });

  describe('isDuplicateKeyError', () => {
    it('detects MySQL ER_DUP_ENTRY errors directly and via Drizzle cause', () => {
      const driverError = Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
      expect(isDuplicateKeyError(driverError)).toBe(true);

      const wrapped = new Error('Failed query: insert into ...', { cause: driverError });
      expect(isDuplicateKeyError(wrapped)).toBe(true);
    });

    it('detects SQLite / Cloudflare D1 unique and primary key constraint errors', () => {
      const sqliteUnique = Object.assign(new Error('UNIQUE constraint failed: users.email'), {
        code: 'SQLITE_CONSTRAINT_UNIQUE',
      });
      expect(isDuplicateKeyError(sqliteUnique)).toBe(true);

      const sqlitePk = Object.assign(new Error('PRIMARY KEY constraint failed'), {
        code: 'SQLITE_CONSTRAINT_PRIMARYKEY',
      });
      expect(isDuplicateKeyError(sqlitePk)).toBe(true);

      const d1Generic = Object.assign(new Error('D1_ERROR: UNIQUE constraint failed: enrollments.user_id'), {
        code: 'SQLITE_CONSTRAINT',
      });
      expect(isDuplicateKeyError(d1Generic)).toBe(true);

      const d1NoCode = new Error('D1_ERROR: UNIQUE constraint failed: payments.id');
      expect(isDuplicateKeyError(d1NoCode)).toBe(true);
    });

    it('does not treat foreign key or other errors as duplicate key errors', () => {
      const fkError = Object.assign(new Error('FOREIGN KEY constraint failed'), {
        code: 'SQLITE_CONSTRAINT_FOREIGNKEY',
      });
      expect(isDuplicateKeyError(fkError)).toBe(false);

      const genericFk = Object.assign(new Error('FOREIGN KEY constraint failed'), {
        code: 'SQLITE_CONSTRAINT',
      });
      expect(isDuplicateKeyError(genericFk)).toBe(false);

      const unrelated = Object.assign(new Error('Connection lost'), { code: 'ECONNRESET' });
      expect(isDuplicateKeyError(unrelated)).toBe(false);
    });
  });
});
