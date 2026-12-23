// routes/admin.js — Backups + maintenance (Super Admin only)
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole, superAdminOnly } from '../middleware/auth.js';
import { backupFilename, backupRecipients, createBackup } from '../lib/backup.js';
import { smtpConfig } from '../lib/agent/mail.js';
import { computeTripProfit } from '../lib/balances.js';
import { syncClientBalance, syncVendorBalance } from '../lib/syncBalances.js';
import { writeAudit } from '../lib/audit.js';

const router = Router();
router.use(authenticate);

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

const BACKUP_FIELDS = { id: true, day: true, kind: true, size: true, counts: true, createdAt: true };
const backupRow = r => ({ ...r, counts: JSON.parse(r.counts), filename: backupFilename(r) });

router.get('/backups', superAdminOnly, async (req, res, next) => {
  try {
    const rows = await prisma.backup.findMany({ select: BACKUP_FIELDS, orderBy: { createdAt: 'desc' } });
    return res.json({ data: rows.map(backupRow), emailing: smtpConfig().configured && backupRecipients().length > 0 });
  } catch (e) { next(e); }
});

router.post('/backups', superAdminOnly, async (req, res, next) => {
  try {
    const made = await createBackup(prisma, { kind: 'manual' });
    await writeAudit(prisma, { table: 'backups', recordId: made.id, action: 'create', newValues: { size: made.size }, userId: req.user?.id });
    return res.status(201).json({ data: { id: made.id, filename: backupFilename(made), size: made.size } });
  } catch (e) { next(e); }
});

router.get('/backups/:id/download', superAdminOnly, async (req, res, next) => {
  try {
    const row = await prisma.backup.findUnique({ where: { id: parseInt(req.params.id) || 0 } });
    if (!row) return res.status(404).json({ error: 'Backup not found' });
    await writeAudit(prisma, { table: 'backups', recordId: row.id, action: 'download', userId: req.user?.id });
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${backupFilename(row)}"`);
    return res.send(Buffer.from(row.data));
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
