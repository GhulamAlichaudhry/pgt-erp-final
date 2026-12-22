// prisma/seed.js — bootstrap users for an EMPTY database only.
// Existing users are never updated, deleted, or given a new password.
// Run: node prisma/seed.js
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

const prisma = new PrismaClient();

const WEAK = new Set(['admin123', 'password', 'changeme123!', 'changeme123']);

function passwordFromEnv(name) {
  const specific = process.env[name];
  const shared = process.env.SEED_PASSWORD;
  const chosen = specific || shared;
  if (!chosen) {
    return { password: crypto.randomBytes(18).toString('base64url'), generated: true };
  }
  if (chosen.length < 10 || WEAK.has(chosen.toLowerCase())) {
    throw new Error(`${specific ? name : 'SEED_PASSWORD'} is too short or is a known weak password`);
  }
  return { password: chosen, generated: false };
}

async function main() {
  await prisma.tenant.upsert({
    where: { id: 'default' },
    update: {},
    create: { id: 'default', name: 'PGT International', slug: 'pgt', plan: 'standard' },
  });

  const userCount = await prisma.user.count();
  if (userCount > 0) {
    console.log(`Seed skipped: ${userCount} user(s) already exist. No passwords were changed.`);
    return;
  }

  const accounts = [
    { id: 'usr-001', name: 'Owner', email: 'ceo@pgtinternational.com', role: 'Super Admin', branch: 'SWL', initials: 'OW', env: 'SEED_SUPER_ADMIN_PASSWORD' },
    { id: 'usr-002', name: 'Finance Manager', email: 'finance@pgtinternational.com', role: 'Manager Finance', branch: 'SWL', initials: 'FM', env: 'SEED_FINANCE_PASSWORD' },
    { id: 'usr-003', name: 'Operations', email: 'ops@pgtinternational.com', role: 'Operations', branch: 'KHI', initials: 'OP', env: 'SEED_OPS_PASSWORD' },
  ];

  const created = [];
  for (const account of accounts) {
    const { password, generated } = passwordFromEnv(account.env);
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.create({
      data: {
        id: account.id,
        name: account.name,
        email: account.email,
        passwordHash,
        role: account.role,
        tenantId: 'default',
        branch: account.branch,
        phone: null,
        initials: account.initials,
        isActive: true,
      },
    });
    created.push({ email: account.email, role: account.role, password, generated });
  }

  console.log('Created bootstrap users on an empty database.');
  const generated = created.filter(row => row.generated);
  if (generated.length) {
    console.log('One-time passwords (not written to the repo). Store them somewhere private:');
    for (const row of generated) console.log(`  ${row.email}  ${row.role}  ${row.password}`);
  } else {
    console.log('Passwords were taken from the environment and are not printed.');
  }
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());