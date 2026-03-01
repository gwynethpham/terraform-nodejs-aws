import * as bcrypt from 'bcrypt';
import dataSource from '../data-source';
import { User, UserRole } from '../../modules/users/entities/user.entity';

interface SeedAccount {
  email: string;
  password: string | undefined;
  displayName: string;
  role: UserRole;
}

async function runSeed() {
  if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
    throw new Error('Refusing to seed demo accounts in production. Pass --force to override.');
  }

  const accounts: SeedAccount[] = [
    {
      email: process.env.SEED_ADMIN_EMAIL ?? 'admin@example.com',
      password: process.env.SEED_ADMIN_PASSWORD,
      displayName: 'System Admin',
      role: 'admin',
    },
    {
      email: process.env.SEED_USER_EMAIL ?? 'user@example.com',
      password: process.env.SEED_USER_PASSWORD,
      displayName: 'Demo User',
      role: 'user',
    },
  ];

  await dataSource.initialize();
  console.log('🌱 Connected to database for seeding...');

  const users = dataSource.getRepository(User);

  for (const account of accounts) {
    if (!account.password) {
      console.warn(`⚠️  Skipping ${account.email}: password env var is not set.`);
      continue;
    }
    const email = account.email.trim().toLowerCase();
    if (await users.exists({ where: { email } })) {
      console.log(`ℹ️  ${email} already exists.`);
      continue;
    }
    await users.save(
      users.create({
        email,
        displayName: account.displayName,
        role: account.role,
        passwordHash: await bcrypt.hash(account.password, 12),
        isActive: true,
      }),
    );
    console.log(`✅ Created ${account.role}: ${email} (password from .env)`);
  }

  await dataSource.destroy();
  console.log('✨ Seeding completed.');
}

runSeed().catch(async (err) => {
  console.error('❌ Seeding failed:', err instanceof Error ? err.message : err);
  if (dataSource.isInitialized) await dataSource.destroy();
  process.exit(1);
});
