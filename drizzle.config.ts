import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

config({ path: '.env.local' });

export default defineConfig({
  out: './drizzle-d1',
  schema: './src/lib/db/schema.ts',
  dialect: 'sqlite',
});
