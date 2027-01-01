// routes/assets.js — things PGT itself owns: the register, and the history of each one.
// The register itself does not touch cash flow or profit. A record is never erased: removing hides it, and it can be put back.
// The one exception is a bank installment: it writes its own Cash Flow entry, which company profit subtracts.
import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { writeAudit } from '../lib/audit.js';
import { withDetails } from '../lib/assetRows.js';
import { resolveRules } from '../lib/agent/alerts.js';
import { todayIn } from '../lib/agent/dates.js';
import { assetChanges, assetNo, cleanAsset, cleanRepair, dayText, HERE, rupees, serialKey } from '../../frontend/src/lib/assets.js';
import { cleanInstallment, cleanLoan, INSTALLMENT_HEAD, installmentDesc, isPerson } from '../../frontend/src/lib/installments.js';
import { monthLabel } from '../../frontend/src/lib/payrollMonth.js';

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

// ── Bank loan, private seller, and installments ─────────────────
// Money: Accounts Manager and above write, change and delete. Everyone who sees the asset sees them.
// Every payment writes its own Cash Flow entry, unless it is marked as already written in Cash Flow by hand.

const lock = tx => tx.$executeRaw`SELECT pg_advisory_xact_lock(724002)`;
const TX = { timeout: 30000, maxWait: 10000 };
const fail = (status, error) => Object.assign(new Error(error), { status, expose: true });
const sendFail = (res, next) => e => (e.expose ? res.status(e.status).json({ error: e.error || e.message }) : next(e));
const loanLine = l => (isPerson(l)
  ? `Bought on installments from ${l.bank}, price ${rupees(l.price)}${l.closed ? ', finished' : ''}`
  : `Bank loan: ${l.bank}, ${rupees(l.monthly)} a month${l.months ? ` for ${l.months} months` : ''}${l.closed ? ', finished' : ''}`);
const payName = (i, loan) => (isPerson(loan) ? `${i.kind === 'down' ? 'Down payment' : 'Payment'} to ${loan.bank}` : `${i.extra ? 'Extra payment' : 'Installment'} for ${monthLabel(i.forMonth)}`);
const payLine = (i, loan, what) => `${payName(i, loan)} ${what}, paid ${dayText(i.paidOn)}${i.bank ? ` from ${i.bank}` : ''}${i.recordOnly ? ' (already in Cash Flow, recorded only)' : ''}`;

/** To a bank, the month already has its installment, unless this one is an extra payment. A person has no months. */
async function twin(tx, assetId, data, loan, exceptId = 0) {
  if (data.extra || isPerson(loan)) return null;
  return tx.assetInstallment.findFirst({ where: { assetId, forMonth: data.forMonth, extra: false, id: { not: exceptId } } });
}
const twinError = (data, row) => `${monthLabel(data.forMonth)} already has its installment (${rupees(row.amount)}, paid ${dayText(row.paidOn)}). Change that one, or tick “Extra payment” if this is a second payment.`;
const oneDown = async (tx, assetId, exceptId = 0) => tx.assetInstallment.findFirst({ where: { assetId, kind: 'down', id: { not: exceptId } } });

/** Writes the Cash Flow entry, the same way payroll writes its own. */
async function cashEntry(tx, req, asset, data, loan) {
  const last = await tx.expense.findFirst({ where: { office: 'SWL', date: { lte: data.paidOn } }, orderBy: [{ date: 'desc' }, { id: 'desc' }] });
  return tx.expense.create({
    data: {
      date: data.paidOn, cat: INSTALLMENT_HEAD, desc: installmentDesc(asset, data, loan), amt: data.amount, type: 'out', office: 'SWL',
      bank: data.bank, balance: (last?.balance || 0) - data.amount, createdById: req.user?.id || null,
    },
  });
}

/** Saves one payment, with its Cash Flow entry unless it is recorded only. */
async function addPayment(tx, req, asset, loan, data) {
  const same = await twin(tx, asset.id, data, loan);
  if (same) throw fail(409, twinError(data, same));
  if (data.kind === 'down' && await oneDown(tx, asset.id)) throw fail(409, 'The down payment is already written. Correct that one instead.');
  const entry = data.recordOnly ? null : await cashEntry(tx, req, asset, data, loan);
  const row = await tx.assetInstallment.create({ data: { ...data, assetId: asset.id, expenseId: entry?.id ?? null, byName: req.user?.name || null, createdById: req.user?.id || null } });
  await tx.assetEvent.create({ data: event(req, asset.id, data.paidOn, 'installment', payLine(data, loan, 'written'), data.amount) });
  return { row, entry };
}

// PUT /v1/assets/:id/loan — the loan details, new or changed. Initial payment and plan may be saved together.
router.put('/:id/loan', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const asset = await find(req);
    if (!asset) return missing(res);
    const b = req.body || {};
    const { data, error } = cleanLoan(b);
    if (error) return res.status(400).json({ error });
    const before = await prisma.vehicleLoan.findUnique({ where: { assetId: asset.id } });
    if (before && before.kind !== data.kind && await prisma.assetInstallment.count({ where: { assetId: asset.id } })) {
      return res.status(400).json({ error: 'Payments are already written, so this cannot change between a bank and a person. Delete the payments first if it was chosen by mistake.' });
    }
    let down = null;
    let initialPayment = null;
    if (b.initialPayment != null) {
      if (before) return res.status(409).json({ error: 'A payment plan is already recorded. Add the payment to that plan instead.' });
      if (b.down && Number(String(b.down.amount ?? '').replace(/[,\s]/g, ''))) return res.status(400).json({ error: 'Send one initial payment or down payment, not both.' });
      const checked = cleanInstallment(b.initialPayment, { today: todayIn(), loan: data });
      if (checked.error) return res.status(400).json({ error: checked.error });
      initialPayment = checked.data;
    }
    const wantsDown = !before && isPerson(data) && b.down && String(b.down.amount ?? '').trim() !== '' && Number(String(b.down.amount).replace(/[,\s]/g, '')) !== 0;
    if (wantsDown) {
      const checked = cleanInstallment({ ...b.down, kind: 'down' }, { today: todayIn(), loan: data });
      if (checked.error) return res.status(400).json({ error: `Down payment: ${checked.error.toLowerCase()}` });
      down = checked.data;
    }
    const made = await prisma.$transaction(async tx => {
      await lock(tx);
      if (initialPayment && await tx.vehicleLoan.findUnique({ where: { assetId: asset.id } })) throw fail(409, 'A payment plan is already recorded. Refresh the asset before adding the payment.');
      const saved = before
        ? await tx.vehicleLoan.update({ where: { assetId: asset.id }, data })
        : await tx.vehicleLoan.create({ data: { ...data, assetId: asset.id, createdById: req.user?.id || null } });
      const line = loanLine(saved);
      if (!before || loanLine(before) !== line) await tx.assetEvent.create({ data: event(req, asset.id, todayIn(), 'changed', before ? `${line} (before: ${loanLine(before).replace(/^Bank loan: |^Bought on installments from /, '')})` : line) });
      return initialPayment || down ? addPayment(tx, req, asset, saved, initialPayment || down) : null;
    }, TX);
    await writeAudit(prisma, { table: 'vehicle_loans', recordId: asset.id, action: before ? 'update' : 'create', oldValues: before, newValues: data, userId: req.user?.id });
    return res.json({ data: await shapeOne(asset), expense: made?.entry || null, installment: made?.row || null });
  } catch (e) { sendFail(res, next)(e); }
});

// POST /v1/assets/:id/installments — one payment
router.post('/:id/installments', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const asset = await find(req);
    if (!asset) return missing(res);
    const loan = await prisma.vehicleLoan.findUnique({ where: { assetId: asset.id } });
    if (!loan) return res.status(400).json({ error: 'Write the loan details first: who is paid, and how much.' });
    const { data, error } = cleanInstallment(req.body || {}, { today: todayIn(), loan });
    if (error) return res.status(400).json({ error });
    const made = await prisma.$transaction(async tx => {
      await lock(tx);
      return addPayment(tx, req, asset, loan, data);
    }, TX);
    await writeAudit(prisma, { table: 'asset_installments', recordId: made.row.id, action: 'create', newValues: made.row, userId: req.user?.id });
    return res.status(201).json({ data: await shapeOne(asset), installment: made.row, expense: made.entry });
  } catch (e) { sendFail(res, next)(e); }
});

// PUT /v1/assets/:id/installments/:iid — a mistake corrected; its Cash Flow entry changes with it
router.put('/:id/installments/:iid', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const asset = await find(req);
    if (!asset) return missing(res);
    const before = await prisma.assetInstallment.findFirst({ where: { id: parseInt(req.params.iid) || 0, assetId: asset.id } });
    if (!before) return res.status(404).json({ error: 'This installment was not found. It may have been deleted.' });
    const loan = await prisma.vehicleLoan.findUnique({ where: { assetId: asset.id } });
    const { data, error } = cleanInstallment({ ...before, ...(req.body || {}) }, { today: todayIn(), loan });
    if (error) return res.status(400).json({ error });
    const made = await prisma.$transaction(async tx => {
      await lock(tx);
      const same = await twin(tx, asset.id, data, loan, before.id);
      if (same) throw fail(409, twinError(data, same));
      if (data.kind === 'down' && await oneDown(tx, asset.id, before.id)) throw fail(409, 'The down payment is already written. Correct that one instead.');
      const fields = { date: data.paidOn, desc: installmentDesc(asset, data, loan), amt: data.amount, bank: data.bank };
      const old = before.expenseId ? await tx.expense.findUnique({ where: { id: before.expenseId } }) : null;
      let entry = null;
      if (data.recordOnly) { if (old) await tx.expense.delete({ where: { id: old.id } }); } // now marked as already in Cash Flow
      else entry = old ? await tx.expense.update({ where: { id: old.id }, data: fields }) : await cashEntry(tx, req, asset, data, loan);
      const row = await tx.assetInstallment.update({ where: { id: before.id }, data: { ...data, expenseId: entry?.id ?? null } });
      const changed = [
        before.forMonth !== data.forMonth && !isPerson(loan) && `month ${monthLabel(before.forMonth)} → ${monthLabel(data.forMonth)}`,
        before.amount !== data.amount && `amount ${rupees(before.amount)} → ${rupees(data.amount)}`,
        before.paidOn !== data.paidOn && `paid ${dayText(before.paidOn)} → ${dayText(data.paidOn)}`,
        (before.bank || '') !== (data.bank || '') && `from ${before.bank || 'empty'} → ${data.bank || 'empty'}`,
        before.extra !== data.extra && (data.extra ? 'now an extra payment' : 'now the month’s installment'),
        before.recordOnly !== data.recordOnly && (data.recordOnly ? 'now recorded only, its Cash Flow entry was taken out' : 'now has its own Cash Flow entry'),
      ].filter(Boolean);
      if (changed.length) await tx.assetEvent.create({ data: event(req, asset.id, todayIn(), 'changed', `${payName(data, loan)} corrected: ${changed.join('; ')}`) });
      return { row, entry, dropped: data.recordOnly && old ? old.id : null };
    }, TX);
    await writeAudit(prisma, { table: 'asset_installments', recordId: before.id, action: 'update', oldValues: before, newValues: made.row, userId: req.user?.id });
    return res.json({ data: await shapeOne(asset), installment: made.row, expense: made.entry, expenseId: made.dropped });
  } catch (e) { sendFail(res, next)(e); }
});

// DELETE /v1/assets/:id/installments/:iid — written by mistake; its Cash Flow entry goes with it
router.delete('/:id/installments/:iid', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const asset = await find(req);
    if (!asset) return missing(res);
    const before = await prisma.assetInstallment.findFirst({ where: { id: parseInt(req.params.iid) || 0, assetId: asset.id } });
    if (!before) return res.status(404).json({ error: 'This installment was already deleted.' });
    const loan = await prisma.vehicleLoan.findUnique({ where: { assetId: asset.id } });
    await prisma.$transaction(async tx => {
      await tx.assetInstallment.delete({ where: { id: before.id } });
      if (before.expenseId) await tx.expense.deleteMany({ where: { id: before.expenseId } });
      await tx.assetEvent.create({ data: event(req, asset.id, todayIn(), 'changed', `Deleted: ${payLine(before, loan, `of ${rupees(before.amount)}`)}.${before.expenseId ? ' Its Cash Flow entry was deleted too.' : ''}`) });
    }, TX);
    await writeAudit(prisma, { table: 'asset_installments', recordId: before.id, action: 'delete', oldValues: before, userId: req.user?.id });
    return res.json({ data: await shapeOne(asset), expenseId: before.expenseId });
  } catch (e) { next(e); }
});

/** Hide a record, or bring it back. */
const setRemoved = isDeleted => async (req, res, next) => {
  try {
    const before = await find(req, !isDeleted);
    if (!before) return missing(res);
    if (isDeleted && await prisma.assetInstallment.count({ where: { assetId: before.id } })) {
      return res.status(400).json({ error: 'This record has bank installments, and they are in Cash Flow and the profit. Delete its installments first, or choose “Sold or lost” if PGT no longer has it.' });
    }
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
