import test from 'node:test';
import assert from 'node:assert/strict';
// Load the server entry first so the route/auth cycle initializes in the same order as production.
import '../server.js';
import {
  requireRole,
  requireAnyRole,
  financialReportsOnly,
  superAdminOnly,
  FINANCIAL_REPORT_ROLES,
} from '../middleware/auth.js';
import reportsRouter from '../routes/reports.js';
import adminRouter from '../routes/admin.js';
import {
  productionSecretProblems,
  redactDatabaseUrl,
  isOriginAllowed,
  isProduction,
} from '../lib/runtimeConfig.js';

function run(mw, role) {
  return new Promise((resolve) => {
    const req = { user: role ? { role } : undefined };
    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); },
    };
    mw(req, res, () => resolve({ status: 200, body: null }));
  });
}

test('financial reports allow the report and finance roles only', async () => {
  for (const role of FINANCIAL_REPORT_ROLES) {
    const allowed = await run(financialReportsOnly, role);
    assert.equal(allowed.status, 200, role);
  }
  for (const role of ['Data Entry', 'Operations', 'Guest']) {
    const denied = await run(financialReportsOnly, role);
    assert.equal(denied.status, 403, role);
  }
  assert.equal((await run(financialReportsOnly, null)).status, 403);
});

test('report router installs the financial role gate', () => {
  const gates = reportsRouter.stack.filter(layer => !layer.route).map(layer => layer.handle);
  assert.ok(gates.includes(financialReportsOnly));
});

test('no route can wipe the data, and backups are Super Admin only', async () => {
  assert.equal((await run(superAdminOnly, 'Super Admin')).status, 200);
  assert.equal((await run(superAdminOnly, 'Manager Finance')).status, 403);
  assert.equal((await run(requireAnyRole('Super Admin'), 'Accounts Manager')).status, 403);

  const routes = adminRouter.stack.filter(entry => entry.route);
  assert.equal(routes.some(entry => /reset|wipe/.test(entry.route.path)), false);
  const backups = routes.filter(entry => entry.route.path.startsWith('/backups'));
  assert.equal(backups.length, 3);
  for (const entry of backups) assert.ok(entry.route.stack.map(x => x.handle).includes(superAdminOnly));

  // The older helper still lets Manager Finance through operational routes.
  assert.equal((await run(requireRole('Super Admin'), 'Manager Finance')).status, 200);
  assert.equal((await run(requireRole('Accounts Manager'), 'Operations')).status, 403);
});

test('production refuses missing, default, and short JWT secrets', () => {
  const strong = 'a'.repeat(32);
  const other = 'b'.repeat(32);
  const base = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:s@db.internal:5432/pgt' };
  assert.deepEqual(productionSecretProblems({ ...base, JWT_SECRET: strong, JWT_REFRESH_SECRET: other }), []);
  assert.ok(productionSecretProblems({ ...base, JWT_REFRESH_SECRET: other }).some(p => p.includes('JWT_SECRET')));
  assert.ok(productionSecretProblems({
    ...base,
    JWT_SECRET: 'pgt-erp-jwt-secret-change-in-prod',
    JWT_REFRESH_SECRET: other,
  }).some(p => p.includes('built-in default')));
  assert.ok(productionSecretProblems({
    ...base,
    JWT_SECRET: strong,
    JWT_REFRESH_SECRET: strong,
  }).some(p => p.includes('different')));
  assert.deepEqual(productionSecretProblems({ NODE_ENV: 'development' }), []);
  assert.equal(isProduction({ RAILWAY_ENVIRONMENT: 'production' }), true);
});

test('database URL log line hides the password', () => {
  const shown = redactDatabaseUrl('postgresql://pgt:super-secret@db.internal:5432/pgt_erp');
  assert.equal(shown.includes('super-secret'), false);
  assert.equal(shown.includes('pgt:'), false);
  assert.match(shown, /db\.internal:5432\/pgt_erp/);
  assert.equal(redactDatabaseUrl(''), '(not set)');
});

test('CORS allows the app origin and rejects a wildcard open proxy', () => {
  const env = { NODE_ENV: 'production', CORS_ORIGIN: '*', RAILWAY_PUBLIC_DOMAIN: 'pgt-erp-final-production.up.railway.app' };
  assert.equal(isOriginAllowed('https://pgt-erp-final-production.up.railway.app', { env }), true);
  assert.equal(isOriginAllowed('https://evil.example', { env }), false);
  assert.equal(isOriginAllowed('https://erp.example.com', {
    env,
    host: 'erp.example.com',
    proto: 'https',
  }), true);
  assert.equal(isOriginAllowed(undefined, { env }), true);
});
