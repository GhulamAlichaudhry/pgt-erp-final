// routes/assets.js — things PGT itself owns: the register, and the history of each one.
// Nothing here touches cash flow or profit. A record is never erased: removing hides it, and it can be put back.
import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { writeAudit } from '../lib/audit.js';
import { withDetails } from '../lib/assetRows.js';
import { resolveRules } from '../lib/agent/alerts.js';
import { todayIn } from '../lib/agent/dates.js';
import { assetChanges, assetNo, cleanAsset, cleanRepair, HERE, serialKey } from '../../frontend/src/lib/assets.js';

const router = Router();
router.use(authenticate);

const FIELDS = ['name', 'category', 'details', 'serial', 'qty', 'buyDate', 'cost', 'supplier', 'location', 'holder',
  'condition', 'status', 'dueKind', 'dueDate', 'goneDate', 'goneAmount', 'notes'];

const shapeOne = async row => (await withDetails(prisma, [row])).data[0];

const event = (req, assetId, date, kind, detail, amount = 0) => ({
  assetId, date, kind, detail, amount, byName: req.user?.name || null, createdById: req.user?.id || null,
});
const find = (req, isDeleted = false) => prisma.asset.findFirst({ where: { id: parseInt(req.params.id) || 0, isDeleted } });
const missing = res => res.status(404).json({ error: 'This asset was not found. It may have been removed.' });

/** The same serial, registration or IMEI number cannot belong to two records. */
async function sameNumber(serial, exceptId = 0) {
  const key = serialKey(serial);
  if (!key) return null;
  const rows = await prisma.asset.findMany({ where: { isDeleted: false, serial: { not: null } }, select: { id: true, name: true, serial: true } });
  const twin = rows.find(r => r.id !== exceptId && serialKey(r.serial) === key);
  return twin ? `Number ${serial} is already written on ${assetNo(twin.id)}, ${twin.name}` : null;
}

// GET /v1/assets — every asset, and what the form suggests
router.get('/', async (req, res, next) => {
  try {
    const [rows, stored] = await Promise.all([
      prisma.asset.findMany({ where: { isDeleted: false }, orderBy: { id: 'desc' } }),
      prisma.alertRule.findMany().catch(() => []),
    ]);
    const within = resolveRules(stored).find(r => r.kind === 'maintenance_due')?.threshold || 60;
    return res.json({ ...(await withDetails(prisma, rows)), within });
  } catch (e) { next(e); }
});

// GET /v1/assets/removed — hidden records, for the people who may put them back
router.get('/removed', requireRole('Super Admin'), async (req, res, next) => {
  try {
    return res.json({ data: (await withDetails(prisma, await prisma.asset.findMany({ where: { isDeleted: true }, orderBy: { id: 'desc' } }))).data });
  } catch (e) { next(e); }
});

// GET /v1/assets/:id/history
router.get('/:id/history', async (req, res, next) => {
  try {
    const rows = await prisma.assetEvent.findMany({ where: { assetId: parseInt(req.params.id) || 0 }, orderBy: [{ date: 'desc' }, { id: 'desc' }] });
    const added = rows.filter(e => e.kind === 'added'); // the start of the record, even when older repairs are written later
    return res.json({ data: [...rows.filter(e => e.kind !== 'added'), ...added] });
  } catch (e) { next(e); }
});

// POST /v1/assets
router.post('/', requireRole('Data Entry'), async (req, res, next) => {
  try {
    const today = todayIn();
    const { data, error } = cleanAsset(req.body || {}, { today });
    const problem = error || await sameNumber(data.serial);
    if (problem) return res.status(400).json({ error: problem });
    const row = await prisma.$transaction(async tx => {
      const made = await tx.asset.create({ data: { ...data, createdById: req.user?.id || null } });
      await tx.assetEvent.create({ data: event(req, made.id, today, 'added', `Added to the register${data.holder ? `, with ${data.holder}` : ''}`) });
      return made;
    });
    await writeAudit(prisma, { table: 'assets', recordId: row.id, action: 'create', newValues: row, userId: req.user?.id });
    return res.status(201).json({ data: await shapeOne(row) });
  } catch (e) { next(e); }
});

// PUT /v1/assets/:id — the whole form, or only the fields that change (a handover, a sale)
router.put('/:id', requireRole('Operations'), async (req, res, next) => {
  try {
    const before = await find(req);
    if (!before) return missing(res);
    const today = todayIn(), b = req.body || {};
    const sent = Object.fromEntries(FIELDS.filter(k => b[k] !== undefined).map(k => [k, b[k]]));
    const { data, error } = cleanAsset({ ...before, ...sent }, { today });
    const problem = error || await sameNumber(data.serial, before.id);
    if (problem) return res.status(400).json({ error: problem });
    const on = /^\d{4}-\d\d-\d\d$/.test(b.on || '') && b.on <= today ? b.on : data.goneDate || today;
    const lines = assetChanges(before, data);
    if (!lines.length) return res.json({ data: await shapeOne(before) });
    const row = await prisma.$transaction(async tx => {
      const saved = await tx.asset.update({ where: { id: before.id }, data });
      for (const line of lines) await tx.assetEvent.create({ data: event(req, before.id, on, 'changed', line) });
      return saved;
    });
    await writeAudit(prisma, { table: 'assets', recordId: row.id, action: 'update', oldValues: before, newValues: row, userId: req.user?.id });
    return res.json({ data: await shapeOne(row) });
  } catch (e) { next(e); }
});

// POST /v1/assets/:id/repairs
router.post('/:id/repairs', requireRole('Data Entry'), async (req, res, next) => {
  try {
    const before = await find(req);
    if (!before) return missing(res);
    const { data, error } = cleanRepair(req.body || {}, { today: todayIn() });
    if (error) return res.status(400).json({ error });
    const status = HERE.includes(req.body.status) && HERE.includes(before.status) ? req.body.status : before.status;
    const row = await prisma.$transaction(async tx => {
      await tx.assetEvent.create({ data: event(req, before.id, data.date, 'repair', data.detail, data.amount) });
      if (status === before.status) return before;
      await tx.assetEvent.create({ data: event(req, before.id, data.date, 'changed', assetChanges(before, { ...before, status })[0]) });
      return tx.asset.update({ where: { id: before.id }, data: { status } });
    });
    await writeAudit(prisma, { table: 'assets', recordId: before.id, action: 'repair', newValues: { ...data, status }, userId: req.user?.id });
    return res.status(201).json({ data: await shapeOne(row) });
  } catch (e) { next(e); }
});

// DELETE /v1/assets/:id/repairs/:eventId — a repair typed by mistake
router.delete('/:id/repairs/:eventId', requireRole('Operations'), async (req, res, next) => {
  try {
    const asset = await find(req);
    const repair = asset && await prisma.assetEvent.findFirst({ where: { id: parseInt(req.params.eventId) || 0, assetId: asset.id, kind: 'repair' } });
    if (!repair) return missing(res);
    await prisma.assetEvent.delete({ where: { id: repair.id } });
    await writeAudit(prisma, { table: 'assets', recordId: asset.id, action: 'delete repair', oldValues: repair, userId: req.user?.id });
    return res.json({ data: await shapeOne(asset) });
  } catch (e) { next(e); }
});

/** Hide a record, or bring it back. */
const setRemoved = isDeleted => async (req, res, next) => {
  try {
    const before = await find(req, !isDeleted);
    if (!before) return missing(res);
    if (!isDeleted) {
      const problem = await sameNumber(before.serial, before.id);
      if (problem) return res.status(400).json({ error: problem });
    }
    const row = await prisma.$transaction(async tx => {
      await tx.assetEvent.create({ data: event(req, before.id, todayIn(), 'removed', isDeleted ? 'Removed from the register' : 'Put back in the register') });
      return tx.asset.update({ where: { id: before.id }, data: { isDeleted } });
    });
    await writeAudit(prisma, { table: 'assets', recordId: row.id, action: isDeleted ? 'delete' : 'restore', oldValues: before, userId: req.user?.id });
    return res.json({ data: await shapeOne(row) });
  } catch (e) { next(e); }
};
router.delete('/:id', requireRole('Super Admin'), setRemoved(true));
router.post('/:id/restore', requireRole('Super Admin'), setRemoved(false));

export default router;
