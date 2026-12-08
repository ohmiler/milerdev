import { drizzle } from 'drizzle-orm/d1';
import { createNodeSqliteD1 } from '../../src/lib/db/node-d1-adapter';
import * as schema from '../../src/lib/db/schema';

export function openE2ESqliteDb() {
  const dbPath = (process.env.E2E_SQLITE_DB_PATH || process.env.SQLITE_DB_PATH || '').trim();
  if (!dbPath || !dbPath.toLowerCase().includes('milerdev_e2e')) {
    throw new Error('Required E2E fixtures require E2E_SQLITE_DB_PATH / SQLITE_DB_PATH pointing to milerdev_e2e');
  }
  const localD1 = createNodeSqliteD1(dbPath);
  return {
    db: drizzle(localD1, { schema }),
    close: () => localD1.close(),
  };
}
