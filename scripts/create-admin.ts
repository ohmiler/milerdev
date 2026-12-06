import dotenv from 'dotenv';
import { hashNewPassword } from '../src/lib/auth/password-storage';
import { users } from '../src/lib/db/schema';
import { assertLocalDatabase } from './local-database-target';

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: '.env.local' });
}

async function createAdmin() {
  assertLocalDatabase(process.env.DATABASE_URL, process.env.NODE_ENV, 'Admin creation');

  const { db } = await import('../src/lib/db');
  const email = 'admin@milerdev.com';
  const password = process.env.INITIAL_ADMIN_PASSWORD ?? '';
  const name = 'Admin User';

  // Check if admin exists
  const existingAdmin = await db.query.users.findFirst({
    where: (users, { eq }) => eq(users.email, email),
  });

  if (existingAdmin) {
    console.log('❌ Admin user already exists');
    return;
  }

  // Hash password
  const passwordHash = await hashNewPassword(password);

  // Create admin
  await db.insert(users).values({
    email,
    name,
    passwordHash,
    role: 'admin',
  });

  console.log('✅ Admin user created successfully!');
  console.log(`📧 Email: ${email}`);
}

createAdmin().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Admin creation failed');
  process.exitCode = 1;
});
