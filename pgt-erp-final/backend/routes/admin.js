// routes/admin.js — Danger zone + maintenance (Super Admin only)
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole, superAdminOnly } from '../middleware/auth.js';
import { resetAllDecision } from '../lib/resetPolicy.js';
import { computeTripProfit } from '../lib/balances.js';
import { syncClientBalance, syncVendorBalance } from '../lib/syncBalances.js';
import { writeAudit } from '../lib/audit.js';

const router = Router();
router.use(authenticate);

// POST /v1/admin/reset-all  (Super Admin only — deletes all operational data)
router.get('/audit', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 40));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
    const [total, rows] = await Promise.all([
      prisma.auditLog.count(),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
        include: { user: { select: { name: true, email: true } } },
      }),
    ]);
    return res.json({
      data: rows.map(r => ({
        id: r.id, table: r.table, recordId: r.recordId, action: r.action,
        oldValues: r.oldValues, newValues: r.newValues, ip: r.ip,
        createdAt: r.createdAt, user: r.user?.name || null, email: r.user?.email || null,
      })),
      total, limit, offset,
    });
  } catch (e) { next(e); }
});

router.post('/reset-all', superAdminOnly, async (req, res, next) => {
  try {
    const decision = resetAllDecision({ role: req.user?.role, body: req.body });
    if (!decision.ok) return res.status(decision.status).json({ error: decision.error });
    await prisma.$transaction(async (tx) => {
      await tx.tripDocument.deleteMany({});
      await tx.taxInvoice.deleteMany({});
      await tx.reminderLog.deleteMany({});
      await tx.ledgerEntry.deleteMany({});
      await tx.payment.deleteMany({});
      await tx.deletedTrip.deleteMany({});
      await tx.trip.deleteMany({});
      await tx.expense.deleteMany({});
      await tx.payrollLine.deleteMany({});
      await tx.payrollRun.deleteMany({});
      await tx.staffAdvance.deleteMany({});
      await tx.staff.deleteMany({});
      await tx.fleet.deleteMany({});
      await tx.client.deleteMany({});
      await tx.vendor.deleteMany({});
      await tx.customOption.deleteMany({});
    });
    await writeAudit(prisma, {
      table: 'system', recordId: 'reset-all', action: 'reset',
      newValues: { at: new Date().toISOString() }, userId: req.user?.id,
    });
    return res.json({ message: 'Full reset complete. All operational data deleted.' });
  } catch (e) { next(e); }
});

/**
 * POST /v1/admin/recompute-profits
 * Recalculates profit for every trip with the canonical formula,
 * then refreshes all client/vendor stored balances.
 */
router.post('/recompute-profits', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const trips = await prisma.trip.findMany();
    let updated = 0;
    for (const t of trips) {
      const profit = computeTripProfit({
        cFr: t.cFreight || 0,
        wsc: t.weightStationCharges || 0,
        ch:  t.clientHalting || 0,
        vFr: t.vFreight || 0,
        mu:  t.munshiyana || 0,
        vh:  t.vendorHalting || 0,
        vwsc: t.vendorWeightStation || 0,
      });
      if (profit !== t.profit) {
        await prisma.trip.update({ where: { id: t.id }, data: { profit } });
        updated++;
      }
    }

    const [clients, vendors] = await Promise.all([
      prisma.client.findMany({ select: { id: true } }),
      prisma.vendor.findMany({ select: { id: true } }),
    ]);
    for (const c of clients) await syncClientBalance(prisma, c.id);
    for (const v of vendors) await syncVendorBalance(prisma, v.id);

    await writeAudit(prisma, {
      table: 'trips', recordId: 'all', action: 'recompute-profits',
      newValues: { scanned: trips.length, updated }, userId: req.user?.id,
    });

    return res.json({
      message: `Recomputed profits for ${trips.length} trips (${updated} changed). Balances refreshed.`,
      data: { scanned: trips.length, updated },
    });
  } catch (e) { next(e); }
});

export default router;
