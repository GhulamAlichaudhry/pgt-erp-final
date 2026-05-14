// routes/admin.js — Danger zone operations (Super Admin only)
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

// POST /v1/admin/reset-all  (Super Admin only — deletes all operational data)
router.post('/reset-all', requireRole('Super Admin'), async (req, res, next) => {
  try {
    // Delete in dependency order
    await prisma.ledgerEntry.deleteMany({});
    await prisma.trip.deleteMany({});
    await prisma.expense.deleteMany({});
    await prisma.payrollRun.deleteMany({});
    await prisma.staff.deleteMany({});
    await prisma.fleet.deleteMany({});
    await prisma.client.deleteMany({});
    await prisma.vendor.deleteMany({});
    await prisma.auditLog.deleteMany({});
    return res.json({ message: 'Full reset complete. All operational data deleted.' });
  } catch (e) { next(e); }
});

export default router;
