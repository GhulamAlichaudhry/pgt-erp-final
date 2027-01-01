// routes/vendors.js
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { checkPartyName, mergeParty } from '../lib/dataChecks.js';
import { writeAudit } from '../lib/audit.js';
import { withLiveVendorBalances, syncVendorBalance } from '../lib/syncBalances.js';
import { buildVendorLedger } from '../../frontend/src/lib/statement.js';

const router = Router();
router.use(authenticate);

// GET /v1/vendors — balances recomputed from trips + payments
router.get('/', async (req, res, next) => {
  try {
    const [vendors, counts] = await Promise.all([
      prisma.vendor.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' }
      }),
      prisma.trip.groupBy({ by: ['vendorId'], _count: { _all: true } }),
    ]);
    // A limited user picks a vendor in the trip form and sees no balances, unless given the Vendors page.
    if (req.limits && !req.limits.vendors) return res.json({ data: vendors.map(v => ({ id: v.id, name: v.name, type: v.type, isActive: v.isActive })) });
    const countMap = new Map(counts.map(row => [row.vendorId, row._count._all]));
    const data = (await withLiveVendorBalances(prisma, vendors))
      .map(v => ({ ...v, tripCount: countMap.get(v.id) || 0 }));
    return res.json({ data });
  } catch (e) { next(e); }
});

// GET /v1/vendors/:id
router.get('/:id', async (req, res, next) => {
  try {
    const vendor = await prisma.vendor.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    return res.json({ data: vendor });
  } catch (e) { next(e); }
});

// GET /v1/vendors/:id/statement — same rows the ledger screen shows
router.get('/:id/statement', async (req, res, next) => {
  try {
    const vendor = await prisma.vendor.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    const [trips, payments] = await Promise.all([
      prisma.trip.findMany({
        where: { vendorId: vendor.id },
        include: { vehicle: true },
        orderBy: { date: 'asc' },
      }),
      prisma.payment.findMany({ where: { vendorId: vendor.id, partyType: 'vendor' } }),
    ]);
    const flat = trips.map(t => ({
      id: t.id, date: t.date, broker: vendor.name, status: t.status,
      vFreight: t.vFreight, munshiyana: t.munshiyana, vendorHalting: t.vendorHalting,
      clientHalting: t.clientHalting, vendorWeightStation: t.vendorWeightStation,
      vehicle: t.vehicle?.reg || '', product: t.product, route: t.route, builty: t.builty,
      vtype: t.vtype, weight: t.weight, bl: t.bl, vFreightMode: t.vFreightMode, vRate: t.vRate,
    }));
    return res.json({ data: buildVendorLedger(vendor, flat, payments) });
  } catch (e) { next(e); }
});

// GET /v1/vendors/:id/ledger
router.get('/:id/ledger', async (req, res, next) => {
  try {
    const entries = await prisma.ledgerEntry.findMany({
      where: { vendorId: parseInt(req.params.id), partyType: 'vendor' },
      orderBy: { entryDate: 'asc' }
    });
    return res.json({ data: entries });
  } catch (e) { next(e); }
});

// POST /v1/vendors — Operations and above can add new vendors
router.post('/', requireRole('Operations'), async (req, res, next) => {
  try {
    const b = req.body;
    const name = await checkPartyName(prisma, 'vendor', b.name, { confirmed: !!b.confirmSimilar });
    const vendor = await prisma.vendor.create({
      data: {
        name:    name,
        phone:   b.phone   || null,
        bank:    b.bank    || null,
        type:    b.type    || 'broker',
        ob:      req.limits ? 0 : (parseInt(b.ob) || 0), // a limited user adds a vendor with no opening balance
      }
    });
    return res.status(201).json({ data: await syncVendorBalance(prisma, vendor.id) });
  } catch (e) { next(e); }
});

// PUT /v1/vendors/:id
router.put('/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const b = req.body;
    const id = parseInt(req.params.id);
    const current = await prisma.vendor.findUnique({ where: { id } });
    if (!current) return res.status(404).json({ error: 'Vendor not found' });
    // A changed name is checked like a new one; an unchanged name is left alone.
    const name = String(b.name ?? current.name).trim() === current.name
      ? current.name
      : await checkPartyName(prisma, 'vendor', b.name, { exceptId: id, confirmed: !!b.confirmSimilar });
    const vendor = await prisma.vendor.update({
      where: { id },
      data: {
        name:    name,
        phone:   b.phone   || null,
        bank:    b.bank    || null,
        type:    b.type    || 'broker',
        ob:      req.limits ? 0 : (parseInt(b.ob) || 0), // a limited user adds a vendor with no opening balance
      }
    });
    // Balance always follows the opening balance, trips and payments.
    return res.json({ data: await syncVendorBalance(prisma, vendor.id) });
  } catch (e) { next(e); }
});

// DELETE /v1/vendors/:id
router.delete('/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const row = await prisma.vendor.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!row) return res.status(404).json({ error: 'Vendor not found' });
    const [live] = await withLiveVendorBalances(prisma, [row]);
    if (live.balance !== 0) {
      return res.status(409).json({ error: `${row.name} still has a balance of Rs ${live.balance.toLocaleString()}. Settle it before removing.` });
    }
    await prisma.vendor.update({ where: { id: parseInt(req.params.id) }, data: { isActive: false } });
    return res.json({ message: 'Vendor deactivated' });
  } catch (e) { next(e); }
});

// POST /v1/vendors/:id/merge — move this name's trips, payments and opening balance onto another and retire it.
// Super Admin only, one pair at a time, after the person confirms the pair in the app.
router.post('/:id/merge', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const fromId = parseInt(req.params.id), intoId = parseInt(req.body.intoId);
    const result = await mergeParty(prisma, 'vendor', fromId, intoId);
    await writeAudit(prisma, { table: 'vendors', recordId: fromId, action: 'merge', oldValues: result.from, newValues: { intoId, moved: result.moved }, userId: req.user?.id });
    return res.json({ data: result.into, moved: result.moved });
  } catch (e) { next(e); }
});

export default router;
