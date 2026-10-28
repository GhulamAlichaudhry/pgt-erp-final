import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { buildFbrPayload, submitToFbr } from '../lib/fbr.js';
import { allocateLocalNumber } from '../lib/invoiceNumber.js';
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
    const items = [{
      description: `${trip.product || 'Freight'} · ${trip.route || ''}`.trim(),
      exclusive: (trip.cFreight || 0) + (trip.clientHalting || 0),
      gst: tax.gstAmount,
      total: tax.totalInvoice,
    }];
    // Reserve the number and the draft row before calling FBR so two
    // requests cannot take the same local number. Existing numbers stay put.
    const draft = await prisma.$transaction(async (tx) => {
      const localNumber = await allocateLocalNumber(tx);
      const payload = buildFbrPayload({
        sellerNtn: process.env.SELLER_NTN || 'B223032',
        buyerNtn: req.body.buyerNtn || '',
        buyerName: trip.client?.name || '',
        invoiceDate: trip.date,
        localNumber,
        items,
      });
      return tx.taxInvoice.create({
        data: {
          tripId: trip.id,
          clientId: trip.clientId,
          status: 'draft',
          localNumber,
          payload: JSON.stringify(payload),
          createdById: req.user?.id || null,
        },
      });
    });
    const payload = JSON.parse(draft.payload);
    const result = await submitToFbr(payload);
    const row = await prisma.taxInvoice.update({
      where: { id: draft.id },
      data: {
        status: result.status,
        fbrInvoiceNo: result.fbrInvoiceNo,
        qrPayload: result.qrPayload,
        error: result.error,
      },
    });
    await writeAudit(prisma, {
      table: 'tax_invoices', recordId: row.id, action: 'create',
      newValues: { localNumber: row.localNumber, status: result.status, fbrInvoiceNo: result.fbrInvoiceNo },
      userId: req.user?.id,
    });
    return res.status(201).json({ data: row });
  } catch (e) { next(e); }
});

export default router;
