// routes/clients.js
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { withLiveClientBalances } from '../lib/syncBalances.js';
import { buildClientLedger } from '../../frontend/src/lib/statement.js';
import { writeAudit } from '../lib/audit.js';

const router = Router();
router.use(authenticate);

function buyerFields(body) {
  const data = {};
  if ('ntnCnic' in body) data.ntnCnic = String(body.ntnCnic || '').trim() || null;
  if ('buyerRegistrationType' in body) {
    const value = String(body.buyerRegistrationType || '').trim();
    data.buyerRegistrationType = value === 'Registered' || value === 'Unregistered' ? value : null;
  }
  if ('buyerProvince' in body) data.buyerProvince = String(body.buyerProvince || '').trim() || null;
  if ('serviceCodeId' in body) {
    const id = parseInt(body.serviceCodeId, 10);
    data.serviceCodeId = Number.isInteger(id) && id > 0 ? id : null;
  }
  return data;
}

// GET /v1/clients — balances recomputed from trips + payments
router.get('/', async (req, res, next) => {
  try {
    const [clients, counts] = await Promise.all([
      prisma.client.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' }
      }),
      prisma.trip.groupBy({ by: ['clientId'], _count: { _all: true } }),
    ]);
    const countMap = new Map(counts.map(row => [row.clientId, row._count._all]));
    const data = (await withLiveClientBalances(prisma, clients))
      .map(c => ({ ...c, tripCount: countMap.get(c.id) || 0 }));
    return res.json({ data });
  } catch (e) { next(e); }
});

// GET /v1/clients/:id
router.get('/:id', async (req, res, next) => {
  try {
    const client = await prisma.client.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!client) return res.status(404).json({ error: 'Client not found' });
    return res.json({ data: client });
  } catch (e) { next(e); }
});

// GET /v1/clients/:id/ledger
router.get('/:id/ledger', async (req, res, next) => {
  try {
    const entries = await prisma.ledgerEntry.findMany({
      where: { clientId: parseInt(req.params.id), partyType: 'client' },
      orderBy: { entryDate: 'asc' }
    });
    return res.json({ data: entries });
  } catch (e) { next(e); }
});

// GET /v1/clients/:id/statement — same rows the ledger screen shows, built on the server
router.get('/:id/statement', async (req, res, next) => {
  try {
    const client = await prisma.client.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!client) return res.status(404).json({ error: 'Client not found' });
    const [trips, payments] = await Promise.all([
      prisma.trip.findMany({
        where: { clientId: client.id },
        include: { vehicle: true },
        orderBy: { date: 'asc' },
      }),
      prisma.payment.findMany({ where: { clientId: client.id, partyType: 'client' } }),
    ]);
    const flat = trips.map(t => ({
      id: t.id, date: t.date, client: client.name, status: t.status,
      cFreight: t.cFreight, clientHalting: t.clientHalting, weightStationCharges: t.weightStationCharges,
      isGSTInvoice: t.isGSTInvoice, invoiceTotal: t.invoiceTotal, gstPct: t.gstPct,
      gstDeduct20: t.gstDeduct20, gstAmount: t.gstAmount, gstDeduction: t.gstDeduction,
      totalInvoice: t.totalInvoice, incomeTax: t.incomeTax,
      vehicle: t.vehicle?.reg || '', product: t.product, route: t.route, builty: t.builty,
    }));
    return res.json({ data: buildClientLedger(client, flat, payments) });
  } catch (e) { next(e); }
});

router.post('/:id/reminders', requireRole('Operations'), async (req, res, next) => {
  try {
    const client = await prisma.client.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!client) return res.status(404).json({ error: 'Client not found' });
    const body = String(req.body.body || '').slice(0, 4000);
    if (!body) return res.status(400).json({ error: 'Reminder text is required' });
    const row = await prisma.reminderLog.create({
      data: {
        clientId: client.id,
        phone: client.phone || null,
        channel: 'whatsapp',
        body,
        createdById: req.user?.id || null,
      },
    });
    await writeAudit(prisma, {
      table: 'reminder_logs', recordId: row.id, action: 'create',
      newValues: { clientId: client.id, phone: client.phone }, userId: req.user?.id,
    });
    return res.status(201).json({ data: { id: row.id, createdAt: row.createdAt } });
  } catch (e) { next(e); }
});

// POST /v1/clients — Operations and above can add new clients
router.post('/', requireRole('Operations'), async (req, res, next) => {
  try {
    const b = req.body;
    const client = await prisma.client.create({
      data: {
        name:        b.name,
        contact:     b.contact   || null,
        phone:       b.phone     || null,
        email:       b.email     || null,
        address:     b.address   || null,
        balance:     parseInt(b.balance)    || 0,
        ob:          parseInt(b.ob)         || 0,
        creditDays:  parseInt(b.creditDays) || 30,
        isGSTClient: b.isGSTClient  || false,
        gstPct:      b.gstPct       || '16',
        gstDeduct20: b.gstDeduct20  || false,
        ...buyerFields(b),
      }
    });
    return res.status(201).json({ data: client });
  } catch (e) { next(e); }
});

// PUT /v1/clients/:id
router.put('/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const b = req.body;
    const client = await prisma.client.update({
      where: { id: parseInt(req.params.id) },
      data: {
        name:        b.name,
        contact:     b.contact   || null,
        phone:       b.phone     || null,
        email:       b.email     || null,
        address:     b.address   || null,
        balance:     parseInt(b.balance)    || 0,
        ob:          parseInt(b.ob)         || 0,
        creditDays:  parseInt(b.creditDays) || 30,
        isGSTClient: b.isGSTClient  || false,
        gstPct:      b.gstPct       || '16',
        gstDeduct20: b.gstDeduct20  || false,
        ...buyerFields(b),
      }
    });
    return res.json({ data: client });
  } catch (e) { next(e); }
});

// DELETE /v1/clients/:id
router.delete('/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    await prisma.client.update({
      where: { id: parseInt(req.params.id) },
      data: { isActive: false }
    });
    return res.json({ message: 'Client deactivated' });
  } catch (e) { next(e); }
});

// POST /v1/clients/:id/payments — record a receipt
router.post('/:id/payments', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const clientId = parseInt(req.params.id);
    const { amount, date, voucherNo, description } = req.body;
    const client = await prisma.client.findUnique({ where: { id: clientId } });

    const credit = parseInt(amount) || 0;
    const entry = await prisma.$transaction(async (tx) => {
      const created = await tx.ledgerEntry.create({
        data: {
          partyType: 'client', clientId,
          entryDate:      date       || new Date().toISOString().slice(0,10),
          voucherNo:      voucherNo  || 'R-' + Date.now(),
          description:    description || 'Payment received',
          debit:  0,
          credit,
          runningBalance: (client?.balance || 0) - credit,
        }
      });
      await tx.client.update({
        where: { id: clientId },
        data: { balance: { decrement: credit } }
      });
      return created;
    });

    return res.status(201).json({ data: entry });
  } catch (e) { next(e); }
});

export default router;
