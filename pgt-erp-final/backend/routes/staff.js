// routes/staff.js — staff advances + custom options
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

// ── STAFF ADVANCE RECORDS ─────────────────────────────────

// GET /v1/staff/advances?staffId=xxx
router.get('/advances', async (req, res, next) => {
  try {
    const { staffId } = req.query;
    const where = staffId ? { staffId } : {};
    const records = await prisma.staffAdvance.findMany({ where, orderBy: { date: 'desc' } });
    return res.json({ data: records });
  } catch (e) { next(e); }
});

// POST /v1/staff/advances
router.post('/advances', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const { staffId, date, amount, note, type } = req.body;
    if (!staffId || !amount) return res.status(400).json({ error: 'staffId and amount required' });

    const record = await prisma.staffAdvance.create({
      data: { staffId, date: date || new Date().toISOString().slice(0,10), amount: parseInt(amount), note: note||'', type: type||'advance', createdBy: req.user?.id||null }
    });

    // Update running advance balance on staff record
    const staff = await prisma.staff.findUnique({ where: { id: staffId } });
    if (staff) {
      const delta = (type === 'repayment') ? -Math.abs(parseInt(amount)) : Math.abs(parseInt(amount));
      const newBalance = Math.max(0, (staff.advance || 0) + delta);
      await prisma.staff.update({ where: { id: staffId }, data: { advance: newBalance } });
    }

    return res.status(201).json({ data: record });
  } catch (e) { next(e); }
});

// DELETE /v1/staff/advances/:id
router.delete('/advances/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const rec = await prisma.staffAdvance.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!rec) return res.status(404).json({ error: 'Not found' });
    // Reverse the balance effect
    const staff = await prisma.staff.findUnique({ where: { id: rec.staffId } });
    if (staff) {
      const delta = (rec.type === 'repayment') ? Math.abs(rec.amount) : -Math.abs(rec.amount);
      const newBalance = Math.max(0, (staff.advance || 0) + delta);
      await prisma.staff.update({ where: { id: rec.staffId }, data: { advance: newBalance } });
    }
    await prisma.staffAdvance.delete({ where: { id: parseInt(req.params.id) } });
    return res.json({ message: 'Advance record deleted' });
  } catch (e) { next(e); }
});

// ── CUSTOM OPTIONS (vehicle types, products, destinations) ─

// GET /v1/staff/options?category=vtype
router.get('/options', async (req, res, next) => {
  try {
    const { category } = req.query;
    const where = category ? { category } : {};
    const opts = await prisma.customOption.findMany({ where, orderBy: { value: 'asc' } });
    return res.json({ data: opts });
  } catch (e) { next(e); }
});

// POST /v1/staff/options
router.post('/options', requireRole('Operations'), async (req, res, next) => {
  try {
    const { category, value } = req.body;
    if (!category || !value) return res.status(400).json({ error: 'category and value required' });
    const opt = await prisma.customOption.upsert({
      where: { category_value: { category, value: value.trim() } },
      update: {},
      create: { category, value: value.trim() }
    });
    return res.status(201).json({ data: opt });
  } catch (e) { next(e); }
});

// DELETE /v1/staff/options/:id
router.delete('/options/:id', requireRole('Operations'), async (req, res, next) => {
  try {
    await prisma.customOption.delete({ where: { id: parseInt(req.params.id) } });
    return res.json({ message: 'Option deleted' });
  } catch (e) { next(e); }
});

export default router;
