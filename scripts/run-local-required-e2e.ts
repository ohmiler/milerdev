// Runs the Required E2E job on this machine the way CI does: it recreates the isolated
// `.data/milerdev_e2e.sqlite` database, migrates it with `drizzle-d1/`, seeds the deterministic
// fixtures, then runs the real-SQLite/D1 integration tests and the required browser journeys.
//   npm run test:e2e:local
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SQLITE_DB_PATH = path.resolve(process.cwd(), '.data/milerdev_e2e.sqlite');
const APP_URL = 'http://127.0.0.1:3100';

function emptyE2EDatabase(): void {
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${SQLITE_DB_PATH}${suffix}`;
    if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
    }
  }
  console.log(`Emptied ${SQLITE_DB_PATH}`);
}

function run(label: string, command: string, args: string[], env: NodeJS.ProcessEnv): void {
  console.log(`\n== ${label}`);
  const result = spawnSync(command, args, { env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) {
    console.error(`${label} failed`);
    process.exit(result.status ?? 1);
  }
}

async function main(): Promise<void> {
  emptyE2EDatabase();
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    SQLITE_DB_PATH,
    E2E_SQLITE_DB_PATH: SQLITE_DB_PATH,
    AUTH_SECRET: randomBytes(32).toString('hex'),
    NEXTAUTH_URL: APP_URL,
    NEXT_PUBLIC_APP_URL: APP_URL,
  };
  run('Migrate', 'npm', ['run', 'db:migrate'], env);
  run('Seed fixtures', 'npm', ['run', 'db:fixtures:e2e'], env);
  run('SQLite/D1 integration tests', 'npx', ['vitest', 'run', '--config', 'vitest.mysql.config.ts'], env);
  run('Required browser journeys', 'npm', ['run', 'test:e2e:required'], env);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
