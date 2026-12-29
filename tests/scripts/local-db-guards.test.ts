import { describe, expect, it } from 'vitest';

import { assertLocalSqliteSeedTarget } from '../../scripts/seed';

describe('local developer database script guards', () => {
  it('refuses to run local SQLite seeding when NODE_ENV=production or path is empty', () => {
    expect(() =>
      assertLocalSqliteSeedTarget('.data/milerdev.sqlite', 'production'),
    ).toThrow('NODE_ENV=production');

    expect(() =>
      assertLocalSqliteSeedTarget('   ', 'development'),
    ).toThrow('SQLITE_DB_PATH');

    expect(() =>
      assertLocalSqliteSeedTarget('.data/milerdev.sqlite', 'development'),
    ).not.toThrow();
  });
});
