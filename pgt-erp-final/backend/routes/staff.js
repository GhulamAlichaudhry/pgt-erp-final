// routes/staff.js — staff advances + custom options
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { writeAudit } from '../lib/audit.js';

const router = Router();
router.use(authenticate);

// ── STAFF ADVANCE RECORDS ─────────────────────────────────

// GET /v1/staff/advances?staffId=xxx
router.get('/advances', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const { staffId } = req.query;
    const where = staffId ? { staffId } : {};
    const records = await prisma.staffAdvance.findMany({ where, orderBy: { date: 'desc' } });
    return res.json({ data: records });
  } catch (e) { next(e); }
});

// POST /v1/staff/advances — also posts to cash flow
router.post('/advances', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const { staffId, date, amount, note, type } = req.body;
    if (!staffId || !amount) return res.status(400).json({ error: 'staffId and amount required' });
    const amt = Math.abs(parseInt(amount));
    if (!amt) return res.status(400).json({ error: 'amount must be a positive number' });
    const advanceType = type || 'advance';

    const staff = await prisma.staff.findUnique({ where: { id: staffId } });
    if (!staff) return res.status(404).json({ error: 'Staff not found' });
    if (!['advance', 'repayment'].includes(advanceType)) return res.status(400).json({ error: 'type must be advance or repayment' });
    if (advanceType === 'repayment' && amt > (staff.advance || 0)) {
      return res.status(400).json({ error: `Repayment is more than the advance owed (Rs ${(staff.advance || 0).toLocaleString()})` });
    }

    const record = await prisma.$transaction(async (tx) => {
      const rec = await tx.staffAdvance.create({
        data: {
          staffId,
          date: date || new Date().toISOString().slice(0, 10),
          amount: amt,
          note: note || '',
          type: advanceType,
          createdBy: req.user?.id || null,
        },
      });

      const delta = advanceType === 'repayment' ? -amt : amt;
      await tx.staff.update({ where: { id: staffId }, data: { advance: { increment: delta } } });

      // Cash flow link
      const last = await tx.expense.findFirst({
        where: { office: 'SWL' },
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
      });
      const prevBal = last?.balance || 0;
      if (advanceType === 'advance') {
        await tx.expense.create({
          data: {
            date: rec.date,
            cat: 'Staff Advances',
            desc: `Advance to ${staff.name} (${staff.id})${note ? ' — ' + note : ''}`,
            amt,
            type: 'out',
            office: 'SWL',
            balance: prevBal - amt,
            createdById: req.user?.id || null,
          },
        });
      } else if (advanceType === 'repayment') {
        await tx.expense.create({
          data: {
            date: rec.date,
            cat: 'Staff Advances',
            desc: `Advance repayment from ${staff.name} (${staff.id})${note ? ' — ' + note : ''}`,
            amt,
            type: 'in',
            office: 'SWL',
            balance: prevBal + amt,
            createdById: req.user?.id || null,
          },
        });
      }

      return rec;
    });

    await writeAudit(prisma, {
      table: 'staff_advances', recordId: record.id, action: 'create',
      newValues: record, userId: req.user?.id,
    });

    return res.status(201).json({ data: record });
  } catch (e) { next(e); }
});

// DELETE /v1/staff/advances/:id
router.delete('/advances/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const rec = await prisma.staffAdvance.findUnique({ where: { id: parseInt(req.params.id) } });
    if (!rec) return res.status(404).json({ error: 'Not found' });
    await prisma.$transaction(async (tx) => {
      const staff = await tx.staff.findUnique({ where: { id: rec.staffId } });
      if (staff) {
        const delta = (rec.type === 'repayment') ? Math.abs(rec.amount) : -Math.abs(rec.amount);
        const newBalance = Math.max(0, (staff.advance || 0) + delta);
        await tx.staff.update({ where: { id: rec.staffId }, data: { advance: newBalance } });
      }
      await tx.staffAdvance.delete({ where: { id: rec.id } });
      // Take its cash entry out of the register too, or cash flow keeps counting it.
      const cash = await tx.expense.findFirst({
        where: {
          cat: 'Staff Advances',
          date: rec.date,
          amt: Math.abs(rec.amount),
          type: rec.type === 'repayment' ? 'in' : 'out',
          desc: { contains: `(${rec.staffId})` },
        },
        orderBy: { id: 'desc' },
      });
      if (cash && !String(rec.note || '').startsWith('Payroll deduction')) await tx.expense.delete({ where: { id: cash.id } });
    });
    await writeAudit(prisma, {
      table: 'staff_advances', recordId: rec.id, action: 'delete',
      oldValues: rec, userId: req.user?.id,
    });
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
