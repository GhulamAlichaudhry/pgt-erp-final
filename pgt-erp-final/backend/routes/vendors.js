// routes/vendors.js
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { withLiveVendorBalances } from '../lib/syncBalances.js';

const router = Router();
router.use(authenticate);

// GET /v1/vendors — balances recomputed from trips + payments
router.get('/', async (req, res, next) => {
  try {
    const vendors = await prisma.vendor.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' }
    });
    const data = await withLiveVendorBalances(prisma, vendors);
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
    const vendor = await prisma.vendor.create({
      data: {
        name:    b.name,
        phone:   b.phone   || null,
        bank:    b.bank    || null,
        type:    b.type    || 'broker',
        balance: parseInt(b.balance) || 0,
        ob:      parseInt(b.ob) || 0,
      }
    });
    return res.status(201).json({ data: vendor });
  } catch (e) { next(e); }
});

// PUT /v1/vendors/:id
router.put('/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const b = req.body;
    const vendor = await prisma.vendor.update({
      where: { id: parseInt(req.params.id) },
      data: {
        name:    b.name,
        phone:   b.phone   || null,
        bank:    b.bank    || null,
        type:    b.type    || 'broker',
        balance: parseInt(b.balance) || 0,
        ob:      parseInt(b.ob) || 0,
      }
    });
    return res.json({ data: vendor });
  } catch (e) { next(e); }
});

// DELETE /v1/vendors/:id
router.delete('/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    await prisma.vendor.update({ where: { id: parseInt(req.params.id) }, data: { isActive: false } });
    return res.json({ message: 'Vendor deactivated' });
  } catch (e) { next(e); }
});

export default router;
