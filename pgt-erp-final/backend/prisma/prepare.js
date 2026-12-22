/**
 * Idempotent steps that must run before `prisma db push`.
 *
 * Prisma 5 refuses `db push` without --accept-data-loss when a unique
 * constraint would be added to a table that already has rows. The only such
 * change across PRs #10, #11 and #12 is tax_invoices.idempotencyKey
 * (index name tax_invoices_idempotencyKey_key, from `prisma migrate diff`).
 *
 * Adding the nullable column and that unique index first makes db push see
 * no unique-constraint diff. PostgreSQL unique indexes allow many NULLs, so
 * existing invoices are not updated, deleted, or renumbered.
 *
 * Checked and left to db push, because they do not warn:
 * - nullable columns on clients and tax_invoices
 * - attemptCount INTEGER NOT NULL DEFAULT 0
 * - non-unique indexes on tax_invoices (tripId, status)
 * - new tables (seller_profiles, service_codes, invoice_counters,
 *   agent_query_logs, agent_api_keys, owner_briefings, alert_rules),
 *   including unique indexes that are created with those empty tables
 * - foreign keys on the new nullable client.serviceCodeId and on the new
 *   agent tables
 * No existing column is dropped, renamed, or retyped.
 *
 * Default tenant: multi-tenancy adds tenantId DEFAULT 'default' to existing
 * tables, then a foreign key to tenants. db push creates the tenants table
 * empty, so that foreign key fails unless the 'default' row exists first.
 * The table is created here with the shape db push expects, and the row is
 * inserted only if it is missing. No existing row is updated or deleted.
 *
 * A database that does not have tax_invoices yet (a brand-new empty
 * database) is left alone. db push creates the full schema, and a unique
 * index on a new table is not a data-loss warning.
 */
import { PrismaClient } from '@prisma/client';
import { fileURLToPath, pathToFileURL } from 'url';
import { realpathSync } from 'fs';

export const TAX_INVOICE_UNIQUE_SQL = [
  'ALTER TABLE "tax_invoices" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT',
  'CREATE UNIQUE INDEX IF NOT EXISTS "tax_invoices_idempotencyKey_key" ON "tax_invoices"("idempotencyKey")',
];

export const DEFAULT_TENANT_SQL = [
  `CREATE TABLE IF NOT EXISTS "tenants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "plan" TEXT NOT NULL DEFAULT 'standard',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS "tenants_slug_key" ON "tenants"("slug")',
  `INSERT INTO "tenants" ("id", "name", "slug") VALUES ('default', 'PGT International', 'pgt') ON CONFLICT DO NOTHING`,
];

// An empty database is left alone: db push creates it and seed.js adds the tenant.
export async function ensureDefaultTenant(prisma) {
  const found = await prisma.$queryRaw`
    SELECT 1 AS ok
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'users'
  `;
  if (!found.length) return { applied: false };
  for (const sql of DEFAULT_TENANT_SQL) {
    await prisma.$executeRawUnsafe(sql);
  }
  console.log('prepare: default tenant is in place');
  return { applied: true };
}

export async function prepareSchema(prisma) {
  const found = await prisma.$queryRaw`
    SELECT 1 AS ok
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tax_invoices'
  `;
  if (!found.length) {
    console.log('prepare: tax_invoices is not present yet; leaving schema creation to prisma db push');
    return { applied: false };
  }
  for (const sql of TAX_INVOICE_UNIQUE_SQL) {
    await prisma.$executeRawUnsafe(sql);
  }
  console.log('prepare: tax_invoices.idempotencyKey unique index is in place (existing rows unchanged)');
  return { applied: true };
}

function runningAsMain() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return pathToFileURL(realpathSync(entry)).href
      === pathToFileURL(realpathSync(fileURLToPath(import.meta.url))).href;
  } catch {
    return false;
  }
}

if (runningAsMain()) {
  const prisma = new PrismaClient();
  prepareSchema(prisma)
    .then(() => ensureDefaultTenant(prisma))
    .catch((error) => {
      console.error('prepare: schema step failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
