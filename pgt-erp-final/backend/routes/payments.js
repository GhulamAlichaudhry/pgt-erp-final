// routes/payments.js — Client & Vendor payment CRUD with edit support
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';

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

// POST /v1/payments — record a new payment (Operations and above)
router.post('/', requireRole('Operations'), async (req, res, next) => {
  try {
    const b = req.body;
    const payment = await prisma.payment.create({
      data: {
        partyType:   b.partyType,
        clientId:    b.clientId  ? parseInt(b.clientId)  : null,
        vendorId:    b.vendorId  ? parseInt(b.vendorId)  : null,
        date:        b.date,
        amount:      parseInt(b.amount),
        bank:        b.bank   || '',
        method:      b.method || 'Online Transfer',
        ref:         b.ref    || null,
        createdById: req.user?.id || null,
      }
    });
    return res.status(201).json({ data: payment });
  } catch(e) { next(e); }
});

// PUT /v1/payments/:id — edit a payment (audit trail)
router.put('/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const b = req.body;
    const existing = await prisma.payment.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Payment not found' });

    const payment = await prisma.payment.update({
      where: { id },
      data: {
        date:      b.date    || existing.date,
        amount:    parseInt(b.amount)  || existing.amount,
        bank:      b.bank    ?? existing.bank,
        method:    b.method  ?? existing.method,
        ref:       b.ref     ?? existing.ref,
        isEdited:  true,
        oldAmount: existing.amount,
        editedAt:  new Date().toLocaleString('en-PK'),
        editedBy:  req.user?.name || req.user?.email || 'user',
      }
    });
    return res.json({ data: payment });
  } catch(e) { next(e); }
});


export default router;
