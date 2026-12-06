import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { assertLocalDatabase } from '../../scripts/local-database-target';

describe('local developer database script guards', () => {
  it.each(['scripts/seed.ts', 'scripts/create-admin.ts'])(
    '%s enforces assertLocalDatabase() before connecting',
    (scriptPath) => {
      const source = readFileSync(resolve(process.cwd(), scriptPath), 'utf8');

      expect(source).toContain("from './local-database-target'");
      expect(source).toContain('assertLocalDatabase(');

      const guardIndex = source.indexOf('assertLocalDatabase(');
      const connectIndex = Math.max(
        source.indexOf('mysql.createConnection'),
        source.indexOf("import('../src/lib/db')"),
      );
      expect(guardIndex).toBeGreaterThan(-1);
      expect(connectIndex).toBeGreaterThan(guardIndex);
    },
  );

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
