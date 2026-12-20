import { describe, expect, it } from 'vitest';

import { assertLocalDatabase } from '../../scripts/local-database-target';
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

  it('rejects production NODE_ENV and non-loopback hosts', () => {
    expect(() =>
      assertLocalDatabase('mysql://root@127.0.0.1:3307/milerdev', 'production', 'Database seed'),
    ).toThrow('NODE_ENV=production');

    expect(() =>
      assertLocalDatabase('mysql://user:pass@prod.railway.internal:3306/milerdev', 'development', 'Database seed'),
    ).toThrow('localhost');

    expect(() =>
      assertLocalDatabase('mysql://root@127.0.0.1:3307/milerdev', 'development', 'Database seed'),
    ).not.toThrow();
  });
});
