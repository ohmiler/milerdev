import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  out: './drizzle-d1',
  schema: './src/lib/db/schema.ts',
  dialect: 'sqlite',
});
