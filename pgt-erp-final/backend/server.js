// server.js — PGT International ERP Backend
import 'dotenv/config';
import express      from 'express';
import cors         from 'cors';
import helmet       from 'helmet';
import rateLimit    from 'express-rate-limit';
import { PrismaClient } from '@prisma/client';
import { fileURLToPath, pathToFileURL } from 'url';
import { dirname, join } from 'path';
import { realpathSync } from 'fs';
import {
  applyDevDefaults,
  productionSecretProblems,
  redactDatabaseUrl,
  isOriginAllowed,
  isProduction,
} from './lib/runtimeConfig.js';
import { logAskPgtError } from './lib/agent/llm.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function runningAsMain() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const entryUrl = pathToFileURL(realpathSync(entry)).href;
    const selfUrl = pathToFileURL(realpathSync(fileURLToPath(import.meta.url))).href;
    return entryUrl === selfUrl;
  } catch {
    return false;
  }
}

const isDirectRun = runningAsMain();

applyDevDefaults();
const secretProblems = productionSecretProblems();
if (secretProblems.length && isDirectRun) {
  console.error('Refusing to start. Production configuration is not safe:');
  for (const problem of secretProblems) console.error(`  - ${problem}`);
  console.error('Set JWT_SECRET, JWT_REFRESH_SECRET, DATABASE_URL, and NODE_ENV=production in Railway before deploying.');
  process.exit(1);
}

import authRouter     from './routes/auth.js';
import tripsRouter    from './routes/trips.js';
import clientsRouter  from './routes/clients.js';
import vendorsRouter  from './routes/vendors.js';
import fleetRouter    from './routes/fleet.js';
import financeRouter  from './routes/finance.js';
import reportsRouter  from './routes/reports.js';
import adminRouter    from './routes/admin.js';
import staffRouter    from './routes/staff.js';
import paymentsRouter from './routes/payments.js';
import invoicesRouter from './routes/invoices.js';
import fbrRouter      from './routes/fbr.js';
import agentRouter    from './routes/agent.js';
import agentApiRouter from './routes/agentApi.js';
import intelligenceRouter from './routes/intelligence.js';
import tenantsRouter  from './routes/tenants.js';
import currentTenantRouter from './routes/currentTenant.js';
import publicApiRouter from './routes/publicApi.js';
import integrationsRouter from './routes/integrations.js';

import { tenantExtension, runAsSystem } from './lib/tenant.js';
import { retryDue } from './lib/ecosystem/webhooks.js';

// Every tenant-owned model is scoped automatically by the request context.
export const prisma = new PrismaClient({ log: ['warn', 'error'] }).$extends(tenantExtension);

const app = express();

// ── SECURITY ──────────────────────────────────────────────────
// CSP stays off: the React bundle relies on inline styles. Helmet still
// sends the other security headers (nosniff, frameguard, referrer policy).
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
if (isProduction()) app.set('trust proxy', 1);

// ── CORS ──────────────────────────────────────────────────────
// Same-origin browser calls (the Railway app serving its own UI) are allowed.
// CORS_ORIGIN=* is ignored. Extra frontends must be listed explicitly.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (!origin) return next();
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = String(forwardedHost || req.headers.host || '').split(',').pop().trim();
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  if (isOriginAllowed(origin, { host, proto })) return next();
  return res.status(403).json({ error: 'Origin not allowed' });
});
app.use(cors({ origin: true, credentials: true }));

app.use(express.json({ limit: '10mb' }));

// ── RATE LIMIT (off locally so development login is not locked) ─
app.use('/v1/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  skip: () => !isProduction(),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in 15 minutes.' },
}));

// ── API ROUTES ────────────────────────────────────────────────
app.use('/v1/tenant',   currentTenantRouter);
app.use('/v1/admin/tenants', tenantsRouter);
app.use('/v1/auth',     authRouter);
app.use('/v1/trips',    tripsRouter);
app.use('/v1/clients',  clientsRouter);
app.use('/v1/vendors',  vendorsRouter);
app.use('/v1/fleet',    fleetRouter);
app.use('/v1',          financeRouter);
app.use('/v1/reports',  reportsRouter);
app.use('/v1/admin',    adminRouter);
app.use('/v1/staff',    staffRouter);
app.use('/v1/payments', paymentsRouter);
app.use('/v1/invoices', invoicesRouter);
app.use('/v1/fbr',      fbrRouter);
app.use('/v1/agent',    agentRouter);
app.use('/v1/intelligence', intelligenceRouter);
app.use('/api/agent',   agentApiRouter);
app.use('/v1/integrations', integrationsRouter);
app.use('/api/v1',      publicApiRouter);

// ── HEALTH CHECK ──────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', app: 'PGT International ERP', time: new Date().toISOString() });
});

// ── SERVE BUILT FRONTEND (production) ────────────────────────
const distPath = join(__dirname, '../frontend/dist');
app.use(express.static(distPath));
app.get('*', (req, res) => {
  // Unmatched API routes must 404 — never fall through without a response (hangs clients)
  if (req.path.startsWith('/v1') || req.path.startsWith('/api') || req.path.startsWith('/health')) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.sendFile(join(distPath, 'index.html'), (err) => {
    if (err) res.status(404).json({ error: 'Frontend not built. Run: cd frontend && npm run build' });
  });
});

// ── ERROR HANDLER ─────────────────────────────────────────────
app.use((err, req, res, _next) => {
  logAskPgtError(err);
  console.error('[ERROR]', err.message);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

// ── START ─────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
if (isDirectRun) {
  import('./lib/fbrQueue.js')
    .then(({ startFbrQueue }) => startFbrQueue(prisma))
    .catch((error) => console.error('[FBR queue] not started', error.message));
  import('./lib/agent/schedule.js')
    .then(({ startBriefingJob }) => startBriefingJob(prisma))
    .catch((error) => console.error('[briefing] not started', error.message));
  // Retry failed webhook deliveries in system context (deliveries carry their tenant).
  setInterval(() => {
    runAsSystem(() => retryDue(prisma).catch(() => {})).catch(() => {});
  }, 60_000).unref();
  app.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('  ╔══════════════════════════════════════════════╗');
    console.log('  ║   PGT International ERP  –  Backend API      ║');
    console.log(`  ║   http://localhost:${PORT}                      ║`);
    console.log('  ╚══════════════════════════════════════════════╝');
    console.log(`  DB:  ${redactDatabaseUrl(process.env.DATABASE_URL)}`);
    console.log('');
  });
}

export { app };
