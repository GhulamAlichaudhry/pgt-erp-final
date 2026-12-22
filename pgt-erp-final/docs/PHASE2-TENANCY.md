# Phase 2 — Multi-tenancy

This branch adds real tenant isolation on top of the Phase 0 + Phase 1 frontend. Existing data is preserved: every business row is assigned to a seeded **`default`** tenant (`PGT International`).

## Data model

- New `Tenant` model: `id`, `name`, `slug` (unique), `plan`, `isActive`, `createdAt`.
- `tenantId` added to 20 business models: users, clients, vendors, fleet, trips, ledger entries, expenses, staff, payroll runs/lines, audit log, deleted trips, payments, staff advances, custom options, tax invoices, trip documents, reminder logs, agent query logs and agent API keys.
- Migration: `backend/prisma/migrations/20261221010000_add_multi_tenancy/migration.sql`. It creates `tenants`, inserts the default tenant **before** adding foreign keys, adds `tenantId TEXT NOT NULL DEFAULT 'default'` to each table, backfills all existing rows automatically, then adds indexes and foreign keys.
- System-wide configuration (`SellerProfile`, `ServiceCode`, `InvoiceCounter`, `AlertRule`, `OwnerBriefing`) is intentionally NOT tenant-scoped.

## How isolation works

1. `backend/lib/tenant.js` holds an `AsyncLocalStorage` tenant context and a pure `scopeArgs()` helper.
2. `PrismaClient` is extended with a `$allOperations` query middleware. For tenant-owned models it injects `tenantId` into `where` (reads/updates/deletes) and `data` (creates/upserts). Model code did **not** need rewriting.
3. `middleware/auth.js` resolves the tenant after authentication and runs the rest of the request inside that context. Normally the tenant comes from `req.user.tenantId`.
4. **Super Admins** may pass `X-Tenant-Id` to act inside another active tenant. The target is validated before use.
5. Login and refresh tokens carry `tenantId`; the frontend stores the selected tenant in `localStorage` and sends `X-Tenant-Id` on every request.
6. Agent API keys are bound to the tenant that created them (`resolveApiKey` returns `tenantId`, `agentApi.js` sets the context). Background jobs explicitly run via `runAsSystem()`.

## New endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/v1/tenant` | authenticated | Current tenant |
| GET | `/v1/admin/tenants` | Super Admin | List tenants with usage counts |
| POST | `/v1/admin/tenants` | Super Admin | Create tenant |
| PUT | `/v1/admin/tenants/:id` | Super Admin | Rename, change plan, activate/deactivate |
| POST | `/v1/admin/tenants/:id/users` | Super Admin | Move a user into a tenant |
| GET | `/v1/admin/tenants/:id/usage` | Super Admin | Tenant usage |

## Frontend

- Tenant context provider (`frontend-v2/src/lib/tenant.tsx`), tenant selector in the top bar for Super Admins, current tenant in the sidebar and Settings.
- New **Tenants** admin page (`/tenants`): usage table, create, switch, activate/deactivate, assign user.
- Switching tenants remounts routed pages so every view refetches inside the new context.
- Demo mode (`?demo=1`) now includes sample tenants and switching.

## Validation

- Backend: **56 passed, 0 failed** (1 pre-existing skip), including 7 new tenant-isolation tests.
- Frontend: typecheck 0 errors, 8/8 tests pass, production build succeeds.
- Server smoke test: starts and mounts all routes with the extended Prisma client.

## Upgrading an existing database

```bash
cd backend
npx prisma migrate deploy     # or: npm run db:push for a development database
node prisma/seed.js           # upserts the default tenant
```

## Known limitations (next iteration)

- `User.email`, `Client.name`, `Vendor.name` and `Fleet.reg` remain globally unique; two tenants cannot yet use the same value.
- Prisma `include`/`nested` reads are executed as part of the parent query and are not separately scoped; all writes stay within the tenant, so cross-tenant links should not occur.
- Global configuration (seller profile, service codes, alert rules, briefings) is shared across tenants.
- A tenant's users cannot yet hold multiple memberships; assignment moves the user's default tenant.
