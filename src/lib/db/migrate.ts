import { drizzle } from 'drizzle-orm/d1';
import { migrate } from 'drizzle-orm/d1/migrator';
import * as dotenv from 'dotenv';
import path from 'path';

import { getSafeMigrationFailureMessage } from './migration-error';
import { createNodeSqliteD1 } from './node-d1-adapter';

if (!process.env.SQLITE_DB_PATH) {
  dotenv.config({ path: '.env.local' });
}

async function main() {
  const dbPath = process.env.SQLITE_DB_PATH?.trim() || '.data/milerdev.sqlite';
  const localD1 = createNodeSqliteD1(dbPath);
  const db = drizzle(localD1);
  const migrationsFolder = path.resolve(process.cwd(), 'drizzle-d1');

  console.log(`Running D1/SQLite migrations on ${dbPath}...`);
  await migrate(db, { migrationsFolder });
  console.log('Migrations complete!');

  localD1.close();
}

main().catch((err) => {
  console.error(getSafeMigrationFailureMessage(err));
  process.exit(1);
});
