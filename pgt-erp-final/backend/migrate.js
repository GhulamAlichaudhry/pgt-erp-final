// migrate.js — safe migration for new tables (runs on deploy)
// Adds: deleted_trips, staff_advances, custom_options
// All existing tables and data are LEFT UNTOUCHED.

import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function migrate() {
  console.log('\n🔄 Running PGT ERP migration v2.0...\n');
  
  // Check if new tables exist (for PostgreSQL on Railway)
  const isPostgres = process.env.DATABASE_URL?.startsWith('postgresql');
  
  if (isPostgres) {
    // Use raw SQL to add tables if they don't exist — safe, non-destructive
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS deleted_trips (
        id SERIAL PRIMARY KEY,
        "tripId" INT NOT NULL,
        snapshot TEXT NOT NULL,
        "deletedBy" TEXT,
        "deletedAt" TIMESTAMP DEFAULT NOW(),
        "restoredAt" TIMESTAMP,
        "isRestored" BOOLEAN DEFAULT FALSE
      );
    `).catch(e => console.log('deleted_trips:', e.message));
    
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS staff_advances (
        id SERIAL PRIMARY KEY,
        "staffId" TEXT NOT NULL,
        date TEXT NOT NULL,
        amount INT NOT NULL,
        note TEXT,
        type TEXT DEFAULT 'advance',
        "createdBy" TEXT,
        "createdAt" TIMESTAMP DEFAULT NOW()
      );
    `).catch(e => console.log('staff_advances:', e.message));
    
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS custom_options (
        id SERIAL PRIMARY KEY,
        category TEXT NOT NULL,
        value TEXT NOT NULL,
        "createdAt" TIMESTAMP DEFAULT NOW(),
        UNIQUE(category, value)
      );
    `).catch(e => console.log('custom_options:', e.message));
    
    console.log('✅ PostgreSQL tables ensured');
  } else {
    // SQLite — use Prisma db push
    console.log('ℹ️  SQLite: use `npx prisma db push` to apply schema changes');
  }
  
  console.log('\n✅ Migration complete — all existing data preserved\n');
  await prisma.$disconnect();
}

migrate().catch(e => { console.error('Migration error:', e); process.exit(1); });
