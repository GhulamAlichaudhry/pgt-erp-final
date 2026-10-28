import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, requireRole, financialReportsOnly } from '../middleware/auth.js';
import { presentInvoice, submitExistingInvoice, submitTripInvoice } from '../lib/fbrInvoice.js';

const router = Router();
router.use(authenticate);

router.get('/', financialReportsOnly, async (req, res, next) => {
  try {
    const where = {};
    if (req.query.status) where.status = String(req.query.status);
    if (req.query.clientId) where.clientId = parseInt(req.query.clientId, 10);
    const rows = await prisma.taxInvoice.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const data = await Promise.all(rows.map(presentInvoice));
    return res.json({ data });
  } catch (e) { next(e); }
});

router.post('/from-trip/:tripId', requireRole('Operations'), async (req, res, next) => {
  try {
    const tripId = parseInt(req.params.tripId, 10);
    const outcome = await submitTripInvoice(prisma, tripId, {
      userId: req.user?.id,
      forceUncertain: req.body?.confirmNotInIris === true,
    });
    const data = await presentInvoice(outcome.data);
    return res.status(outcome.alreadyRegistered ? 200 : 201).json({
      data,
      alreadyRegistered: Boolean(outcome.alreadyRegistered),
    });
  } catch (e) { next(e); }
});

router.post('/:id/resubmit', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const row = await prisma.taxInvoice.findUnique({ where: { id: parseInt(req.params.id, 10) } });
    if (!row) return res.status(404).json({ error: 'Invoice not found' });
    const outcome = await submitExistingInvoice(prisma, row, {
      userId: req.user?.id,
      forceUncertain: req.body?.confirmNotInIris === true,
    });
    return res.json({
      data: await presentInvoice(outcome.data),
      alreadyRegistered: Boolean(outcome.alreadyRegistered),
    });
  } catch (e) { next(e); }
});

export default router;
