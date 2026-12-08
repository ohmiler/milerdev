/**
 * Guard for real-database integration tests: refuses to run unless
 * `SQLITE_DB_PATH` points to an isolated `milerdev_e2e` SQLite file.
 */
export function assertIsolatedIntegrationDb(): string {
  const dbPath = (process.env.SQLITE_DB_PATH ?? '').trim();
  if (!dbPath || !dbPath.toLowerCase().includes('milerdev_e2e')) {
    throw new Error('Integration tests require SQLITE_DB_PATH pointing to a dedicated milerdev_e2e SQLite file');
  }
  return dbPath;
}
