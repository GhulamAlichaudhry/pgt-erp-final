// Multi-tenancy core: request-scoped tenant context + automatic Prisma scoping.
import { AsyncLocalStorage } from 'node:async_hooks';

export const DEFAULT_TENANT_ID = 'default';
export const SYSTEM_TENANT_ID = '*';

const storage = new AsyncLocalStorage();

/** Run a callback (usually the rest of an Express request) inside a tenant. */
export function runWithTenant(tenantId, fn) {
  return storage.run(tenantId, fn);
}

/** Run a callback without any tenant filter — for migrations, jobs and admin work. */
export function runAsSystem(fn) {
  return storage.run(SYSTEM_TENANT_ID, fn);
}

export function getTenantId() {
  return storage.getStore() ?? null;
}

export function requireTenantId() {
  const id = getTenantId();
  if (!id) throw new Error('Tenant context required');
  return id;
}

// Models whose rows belong to exactly one tenant.
// System-wide configuration (SellerProfile, ServiceCode, InvoiceCounter,
// AlertRule, OwnerBriefing) is intentionally not in this set.
export const TENANT_MODELS = new Set([
  'User', 'Client', 'Vendor', 'Fleet', 'Trip', 'LedgerEntry', 'Expense',
  'Staff', 'PayrollRun', 'PayrollLine', 'AuditLog', 'DeletedTrip', 'Payment',
  'StaffAdvance', 'CustomOption', 'TaxInvoice', 'TripDocument', 'ReminderLog',
  'AgentQueryLog', 'AgentApiKey', 'ApiKey', 'Webhook', 'WebhookDelivery',
]);

/**
 * Pure helper — injects tenantId into a Prisma query. Exported for unit tests.
 * `tenantId === SYSTEM_TENANT_ID` or null means "do not filter".
 */
export function scopeArgs(model, operation, args = {}, tenantId = null) {
  if (!TENANT_MODELS.has(model)) return args;
  if (!tenantId || tenantId === SYSTEM_TENANT_ID) return args;

  const scoped = { ...args };
  const addWhere = () => { scoped.where = { ...(scoped.where || {}), tenantId }; };
  const addData = () => {
    scoped.data = Array.isArray(scoped.data)
      ? scoped.data.map(row => ({ ...row, tenantId }))
      : { ...(scoped.data || {}), tenantId };
  };

  switch (operation) {
    case 'findMany':
    case 'findFirst':
    case 'findFirstOrThrow':
    case 'count':
    case 'aggregate':
    case 'groupBy':
    case 'updateMany':
    case 'deleteMany':
      addWhere();
      break;
    case 'findUnique':
    case 'findUniqueOrThrow':
    case 'update':
    case 'delete':
      addWhere();
      break;
    case 'upsert':
      addWhere();
      scoped.create = { ...(scoped.create || {}), tenantId };
      break;
    case 'create':
    case 'createMany':
    case 'createManyAndReturn':
      addData();
      break;
    default:
      break;
  }
  return scoped;
}

/** Prisma Client extension applied to the shared client in server.js. */
export const tenantExtension = {
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const tenantId = getTenantId();
        const safeArgs = scopeArgs(model, operation, args, tenantId);
        return query(safeArgs);
      },
    },
  },
};
