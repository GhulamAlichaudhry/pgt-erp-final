// server.js — PGT International ERP Backend
import 'dotenv/config';
import express      from 'express';
import cors         from 'cors';
import helmet       from 'helmet';
import rateLimit    from 'express-rate-limit';
import { PrismaClient } from '@prisma/client';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── SAFE DEFAULTS ─────────────────────────────────────────────
if (!process.env.JWT_SECRET)         process.env.JWT_SECRET         = 'pgt-erp-jwt-secret-change-in-prod';
if (!process.env.JWT_REFRESH_SECRET) process.env.JWT_REFRESH_SECRET = 'pgt-erp-refresh-secret-change-in-prod';
// Prisma schema uses postgresql — SQLite file: URLs will fail validation
if (!process.env.DATABASE_URL)       process.env.DATABASE_URL       = 'postgresql://pgt:pgt@localhost:5432/pgt_erp';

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

export const prisma = new PrismaClient({ log: ['warn', 'error'] });

const app = express();

// ── SECURITY ──────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// ── CORS ──────────────────────────────────────────────────────
const allowedOrigins = (process.env.CORS_ORIGIN || '*').split(',');
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.some(o => origin.startsWith(o.trim()))) cb(null, true);
    else cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
}));

app.use(express.json({ limit: '10mb' }));

// ── RATE LIMIT (disabled locally, sensible in prod) ───────────
app.use('/v1/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000, max: 50,
  skip: () => process.env.NODE_ENV !== 'production',
  message: { error: 'Too many login attempts. Try again in 15 minutes.' }
}));

// ── API ROUTES ────────────────────────────────────────────────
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

// ── HEALTH CHECK ──────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', app: 'PGT International ERP', time: new Date().toISOString() });
});

// ── SERVE BUILT FRONTEND (production) ────────────────────────
const distPath = join(__dirname, '../frontend/dist');
app.use(express.static(distPath));
app.get('*', (req, res) => {
  // Unmatched API routes must 404 — never fall through without a response (hangs clients)
  if (req.path.startsWith('/v1') || req.path.startsWith('/health')) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.sendFile(join(distPath, 'index.html'), (err) => {
    if (err) res.status(404).json({ error: 'Frontend not built. Run: cd frontend && npm run build' });
  });
});

// ── ERROR HANDLER ─────────────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error('[ERROR]', err.message);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

// ── START ─────────────────────────────────────────────────────
const WEAK_SECRETS = new Set([
  'pgt-erp-jwt-secret-change-in-prod',
  'pgt-erp-refresh-secret-change-in-prod',
  'CHANGE_THIS_TO_A_LONG_RANDOM_STRING',
  'CHANGE_THIS_TO_ANOTHER_LONG_RANDOM_STRING',
]);
if (process.env.NODE_ENV === 'production') {
  const access = process.env.JWT_SECRET;
  const refresh = process.env.JWT_REFRESH_SECRET;
  if (!access || !refresh || WEAK_SECRETS.has(access) || WEAK_SECRETS.has(refresh)) {
    console.warn('JWT_SECRET and JWT_REFRESH_SECRET are still the built-in defaults. Set long random values in the host variables when you can. Starting anyway so the service stays online.');
  }
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════════════╗');
  console.log('  ║   PGT International ERP  –  Backend API      ║');
  console.log(`  ║   http://localhost:${PORT}                      ║`);
  console.log('  ╚══════════════════════════════════════════════╝');
  console.log(`  DB:  ${process.env.DATABASE_URL}`);
  console.log('');
});
