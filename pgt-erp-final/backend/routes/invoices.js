import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { buildFbrPayload, submitToFbr } from '../lib/fbr.js';
import { computeGstInvoice } from '../lib/tax.js';
import { writeAudit } from '../lib/audit.js';

const router = Router();
router.use(authenticate);

router.get('/', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const rows = await prisma.taxInvoice.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
    return res.json({ data: rows });
  } catch (e) { next(e); }
});

router.post('/from-trip/:tripId', requireRole('Operations'), async (req, res, next) => {
  try {
    const trip = await prisma.trip.findUnique({
      where: { id: parseInt(req.params.tripId) },
      include: { client: true },
    });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    const tax = computeGstInvoice({
      cFreight: trip.cFreight,
      clientHalting: trip.clientHalting,
      gstPct: trip.gstPct,
      gstDeduct20: trip.gstDeduct20,
      isGSTInvoice: trip.isGSTInvoice,
    });
    const count = await prisma.taxInvoice.count();
    const localNumber = `PGT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(count + 1).padStart(4, '0')}`;
    const payload = buildFbrPayload({
      sellerNtn: process.env.SELLER_NTN || 'B223032',
      buyerNtn: req.body.buyerNtn || '',
      buyerName: trip.client?.name || '',
      invoiceDate: trip.date,
      localNumber,
      items: [{
        description: `${trip.product || 'Freight'} · ${trip.route || ''}`.trim(),
        exclusive: (trip.cFreight || 0) + (trip.clientHalting || 0),
        gst: tax.gstAmount,
        total: tax.totalInvoice,
      }],
    });
    const result = await submitToFbr(payload);
    const row = await prisma.taxInvoice.create({
      data: {
        tripId: trip.id,
        clientId: trip.clientId,
        status: result.status,
        localNumber,
        fbrInvoiceNo: result.fbrInvoiceNo,
        qrPayload: result.qrPayload,
        payload: JSON.stringify(payload),
        error: result.error,
        createdById: req.user?.id || null,
      },
    });
    await writeAudit(prisma, {
      table: 'tax_invoices', recordId: row.id, action: 'create',
      newValues: { localNumber, status: result.status, fbrInvoiceNo: result.fbrInvoiceNo },
      userId: req.user?.id,
    });
    return res.status(201).json({ data: row });
  } catch (e) { next(e); }
});

export default router;
