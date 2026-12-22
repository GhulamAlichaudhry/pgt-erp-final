// Public, versioned API — authenticated with a tenant-bound API key.
import { Router } from 'express';
import { prisma } from '../server.js';
import { hashApiKey, hasScope, presentApiKey } from '../lib/ecosystem/keys.js';
import { runWithTenant } from '../lib/tenant.js';
import { emit } from '../lib/ecosystem/webhooks.js';

const router = Router();
const hits = new Map();

function rateCheck(keyId) {
  const limit = Number(process.env.PUBLIC_API_RATE_LIMIT || 600);
  const now = Date.now();
  const row = hits.get(keyId);
  if (!row || now - row.start > 3_600_000) { hits.set(keyId, { start: now, count: 1 }); return { ok: true }; }
  row.count += 1;
  return row.count <= limit ? { ok: true } : { ok: false, retryAfterMs: 3_600_000 - (now - row.start) };
}

async function authenticate(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = String(req.headers['x-api-key'] || (header.startsWith('Bearer ') ? header.slice(7) : '')).trim();
  if (!token.startsWith('pgt_live_')) return res.status(401).json({ error: 'API key required' });
  try {
    const key = await prisma.apiKey.findUnique({ where: { keyHash: hashApiKey(token) } });
    if (!key || !key.isActive || (key.expiresAt && key.expiresAt.getTime() < Date.now())) {
      return res.status(401).json({ error: 'API key is invalid, expired or revoked' });
    }
    const rl = rateCheck(key.id);
    if (!rl.ok) return res.status(429).json({ error: 'Rate limit exceeded', retryAfterMs: rl.retryAfterMs });
    prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
    req.apiKey = key;
    return runWithTenant(key.tenantId, () => next());
  } catch (err) { return next(err); }
}

function requireScope(scope) {
  return (req, res, next) => hasScope(req.apiKey, scope)
    ? next()
    : res.status(403).json({ error: `Missing required scope: ${scope}` });
}

function positiveInt(value, fallback, max) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : fallback;
}

router.use(authenticate);

router.get('/status', (req, res) => res.json({
  data: { ...presentApiKey(req.apiKey), tenantId: req.apiKey.tenantId },
  endpoints: ['GET /trips', 'GET /trips/:id', 'GET /clients', 'GET /reports/overview', 'PATCH /trips/:id/status'],
}));

router.get('/trips', requireScope('read:trips'), async (req, res, next) => {
  try {
    const limit = positiveInt(req.query.limit, 50, 100);
    const cursor = positiveInt(req.query.cursor, 0, 2_147_483_647);
    const rows = await prisma.trip.findMany({
      where: cursor ? { id: { gt: cursor } } : {},
      orderBy: { id: 'asc' },
      take: limit,
      select: {
        id: true, date: true, route: true, product: true, status: true,
        cFreight: true, vFreight: true, profit: true, builty: true,
        client: { select: { id: true, name: true } },
        vehicle: { select: { id: true, reg: true } },
      },
    });
    res.json({ data: rows, nextCursor: rows.length === limit ? rows[rows.length - 1].id : null });
  } catch (e) { next(e); }
});

router.get('/trips/:id', requireScope('read:trips'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid trip id' });
    const trip = await prisma.trip.findUnique({
      where: { id },
      include: { client: { select: { id: true, name: true } }, vehicle: { select: { id: true, reg: true } }, vendor: { select: { id: true, name: true } } },
    });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    res.json({ data: trip });
  } catch (e) { next(e); }
});

router.get('/clients', requireScope('read:clients'), async (req, res, next) => {
  try {
    const limit = positiveInt(req.query.limit, 50, 200);
    const rows = await prisma.client.findMany({
      orderBy: { id: 'asc' }, take: limit,
      select: { id: true, name: true, balance: true, creditDays: true, isActive: true, phone: true },
    });
    res.json({ data: rows });
  } catch (e) { next(e); }
});

router.get('/reports/overview', requireScope('read:reports'), async (req, res, next) => {
  try {
    const [trips, clients, vendors, fleet] = await Promise.all([
      prisma.trip.findMany({ select: { cFreight: true, vFreight: true, profit: true, status: true } }),
      prisma.client.aggregate({ _sum: { balance: true }, where: { balance: { gt: 0 } } }),
      prisma.vendor.aggregate({ _sum: { balance: true }, where: { balance: { gt: 0 } } }),
      prisma.fleet.count(),
    ]);
    res.json({ data: {
      tripCount: trips.length,
      revenue: trips.reduce((a, t) => a + (t.cFreight || 0), 0),
      vendorCost: trips.reduce((a, t) => a + (t.vFreight || 0), 0),
      netProfit: trips.reduce((a, t) => a + (t.profit || 0), 0),
      totalReceivables: clients._sum.balance || 0,
      totalPayables: vendors._sum.balance || 0,
      fleetCount: fleet,
    } });
  } catch (e) { next(e); }
});

router.patch('/trips/:id/status', requireScope('write:trips'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '');
    if (!Number.isInteger(id) || !status) return res.status(400).json({ error: 'id and status are required' });
    const before = await prisma.trip.findUnique({ where: { id }, select: { status: true } });
    if (!before) return res.status(404).json({ error: 'Trip not found' });
    const trip = await prisma.trip.update({ where: { id }, data: { status } });
    emit(prisma, 'trip.status_changed', { tripId: id, from: before.status, to: status }).catch(() => {});
    res.json({ data: trip });
  } catch (e) { next(e); }
});

export default router;
