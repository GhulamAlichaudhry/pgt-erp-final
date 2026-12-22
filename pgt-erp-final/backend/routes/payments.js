// routes/payments.js — Client & Vendor payment CRUD with ledger + balance sync
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { syncClientBalance, syncVendorBalance } from '../lib/syncBalances.js';
import { writeAudit } from '../lib/audit.js';

const router = Router();
router.use(authenticate);

// GET /v1/payments?partyType=client&clientId=1
router.get('/', async (req, res, next) => {
  try {
    const { partyType, clientId, vendorId } = req.query;
    const where = {};
    if (partyType)  where.partyType = partyType;
    if (clientId)   where.clientId  = parseInt(clientId);
    if (vendorId)   where.vendorId  = parseInt(vendorId);
    const payments = await prisma.payment.findMany({ where, orderBy:{ date:'desc' } });
    return res.json({ data: payments });
  } catch(e) { next(e); }
});

// GET /v1/payments/banks — get all saved custom banks (must be before /:id)
router.get('/banks', async (req, res, next) => {
  try {
    const options = await prisma.customOption.findMany({
      where: { category: 'bank' },
      orderBy: { value: 'asc' }
    });
    return res.json({ data: options.map(o => o.value) });
  } catch(e) { next(e); }
});

// POST /v1/payments — record a new payment + ledger entry + sync stored balance
router.post('/', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const b = req.body;
    const amount = parseInt(b.amount);
    if (!amount || amount <= 0) return res.status(400).json({ error: 'amount must be a positive number' });
    if (!b.partyType || !['client', 'vendor'].includes(b.partyType)) {
      return res.status(400).json({ error: 'partyType must be client or vendor' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) return res.status(400).json({ error: 'date is required' });
    // Only the party named by partyType, so one payment can never count for both sides.
    const clientId = b.partyType === 'client' && b.clientId ? parseInt(b.clientId) : null;
    const vendorId = b.partyType === 'vendor' && b.vendorId ? parseInt(b.vendorId) : null;
    if (b.partyType === 'client' && !clientId) return res.status(400).json({ error: 'clientId required' });
    if (b.partyType === 'vendor' && !vendorId) return res.status(400).json({ error: 'vendorId required' });

    const payment = await prisma.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          partyType:   b.partyType,
          clientId,
          vendorId,
          date:        b.date,
          amount,
          bank:        b.bank   || '',
          method:      b.method || 'Online Transfer',
          ref:         b.ref    || null,
          createdById: req.user?.id || null,
        }
      });

      await tx.ledgerEntry.create({
        data: {
          partyType: b.partyType,
          clientId,
          vendorId,
          entryDate: b.date || new Date().toISOString().slice(0, 10),
          voucherNo: b.ref || `PAY-${p.id.slice(-6)}`,
          description: `Payment ${b.method || 'Online Transfer'}${b.bank ? ' · ' + b.bank : ''}`,
          debit: 0,
          credit: amount,
          runningBalance: 0,
        }
      });

      if (clientId) await syncClientBalance(tx, clientId);
      if (vendorId) await syncVendorBalance(tx, vendorId);
      return p;
    });

    await writeAudit(prisma, {
      table: 'payments', recordId: payment.id, action: 'create',
      newValues: payment, userId: req.user?.id,
    });

    return res.status(201).json({ data: payment });
  } catch(e) { next(e); }
});

// PUT /v1/payments/:id — edit a payment (audit trail) + re-sync balance
router.put('/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const b = req.body;
    const existing = await prisma.payment.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Payment not found' });

    const newAmount = b.amount !== undefined ? parseInt(b.amount) : existing.amount;
    if (!newAmount || newAmount <= 0) return res.status(400).json({ error: 'amount must be a positive number' });

    const payment = await prisma.$transaction(async (tx) => {
      const updated = await tx.payment.update({
        where: { id },
        data: {
          date:      b.date    || existing.date,
          amount:    newAmount,
          bank:      b.bank    ?? existing.bank,
          method:    b.method  ?? existing.method,
          ref:       b.ref     ?? existing.ref,
          isEdited:  true,
          oldAmount: existing.amount,
          editedAt:  new Date().toLocaleString('en-PK'),
          editedBy:  req.user?.name || req.user?.email || 'user',
        }
      });
      if (updated.clientId) await syncClientBalance(tx, updated.clientId);
      if (updated.vendorId) await syncVendorBalance(tx, updated.vendorId);
      return updated;
    });

    await writeAudit(prisma, {
      table: 'payments', recordId: id, action: 'update',
      oldValues: existing, newValues: payment, userId: req.user?.id,
    });

    return res.json({ data: payment });
  } catch(e) { next(e); }
});


export default router;
