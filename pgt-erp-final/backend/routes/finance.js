// routes/finance.js
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { nextEmployeeId } from '../lib/staffId.js';
import { writeAudit } from '../lib/audit.js';

const router = Router();
router.use(authenticate);

// ── EXPENSES ──────────────────────────────────────────────────

// GET /v1/expenses
router.get('/expenses', async (req, res, next) => {
  try {
    const { office, month } = req.query;
    const where = {};
    if (office) where.office = office;
    if (month)  where.date   = { gte: month + '-01', lte: month + '-31' };
    const expenses = await prisma.expense.findMany({
      where, orderBy: { date: 'asc' }
    });
    return res.json({ data: expenses });
  } catch (e) { next(e); }
});

// POST /v1/expenses
router.post('/expenses', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const b = req.body;
    const expense = await prisma.$transaction(async (tx) => {
      const last = await tx.expense.findFirst({
        where: { office: b.office || 'SWL' },
        orderBy: { date: 'desc' }
      });
      const prevBal = last?.balance || 0;
      const amt = parseInt(b.amt) || 0;
      const newBal = b.type === 'in' ? prevBal + amt : prevBal - amt;
      return tx.expense.create({
        data: {
          date:    b.date,
          cat:     b.cat,
          desc:    b.desc,
          amt,
          type:    b.type || 'out',
          office:  b.office || 'SWL',
          balance: newBal,
          createdById: req.user.id,
        }
      });
    });
    return res.status(201).json({ data: expense });
  } catch (e) { next(e); }
});

// DELETE /v1/expenses/:id
router.delete('/expenses/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    await prisma.expense.delete({ where: { id: parseInt(req.params.id) } });
    return res.json({ message: 'Expense deleted' });
  } catch (e) { next(e); }
});

// ── STAFF ──────────────────────────────────────────────────────

// GET /v1/staff
router.get('/staff', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const staff = await prisma.staff.findMany({
      where: { status: { not: 'Deleted' } },   // exclude hard-deleted
      orderBy: { id: 'asc' }
    });
    return res.json({ data: staff });
  } catch (e) { next(e); }
});

// POST /v1/staff — Emp ID always allocated server-side (EMP001…)
router.post('/staff', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const b = req.body;
    if (!b.name?.trim()) return res.status(400).json({ error: 'Name required' });
    const id = await nextEmployeeId(prisma);
    const staff = await prisma.staff.create({
      data: {
        id,
        name:      b.name.trim(),
        pos:       b.pos     || null,
        dept:      b.dept    || 'Operations',
        phone:     b.phone   || null,
        salary:    parseInt(b.salary)    || 0,
        advance:   parseInt(b.advance)   || 0,
        deduction: parseInt(b.deduction) || 0,
        status:    b.status  || 'Active',
        joinDate:  b.joinDate || null,
        bank:      b.bank    || null,
        acc:       b.acc     || null,
      }
    });
    await writeAudit(prisma, {
      table: 'staff', recordId: staff.id, action: 'create',
      newValues: staff, userId: req.user?.id,
    });
    return res.status(201).json({ data: staff });
  } catch (e) { next(e); }
});

// PUT /v1/staff/:id
router.put('/staff/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const b = req.body;
    const staff = await prisma.staff.update({
      where: { id: req.params.id },
      data: {
        name:      b.name,
        pos:       b.pos     || null,
        dept:      b.dept    || 'Operations',
        phone:     b.phone   || null,
        salary:    parseInt(b.salary)    || 0,
        advance:   parseInt(b.advance)   || 0,
        deduction: parseInt(b.deduction) || 0,
        status:    b.status  || 'Active',
        joinDate:  b.joinDate || null,
        bank:      b.bank    || null,
        acc:       b.acc     || null,
      }
    });
    return res.json({ data: staff });
  } catch (e) { next(e); }
});

// DELETE /v1/staff/:id
router.delete('/staff/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    // Hard delete — remove from DB permanently so it never reappears on reload
    await prisma.staffAdvance.deleteMany({ where: { staffId: req.params.id } });
    await prisma.staff.delete({ where: { id: req.params.id } });
    return res.json({ message: 'Staff member deleted' });
  } catch (e) {
    // If delete fails (e.g. foreign key), fall back to marking Deleted
    try {
      await prisma.staff.update({ where: { id: req.params.id }, data: { status: 'Deleted' } });
      return res.json({ message: 'Staff member removed' });
    } catch (e2) { next(e2); }
  }
});

// POST /v1/staff/:id/advance
router.post('/staff/:id/advance', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const amount = parseInt(req.body.amount) || 0;
    const staff = await prisma.staff.update({
      where: { id: req.params.id },
      data: { advance: { increment: amount } }
    });
    return res.json({ data: staff });
  } catch (e) { next(e); }
});

// ── PAYROLL ────────────────────────────────────────────────────

// GET /v1/payroll/history
router.get('/payroll/history', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const runs = await prisma.payrollRun.findMany({ orderBy: { date: 'desc' } });
    return res.json({ data: runs });
  } catch (e) { next(e); }
});

// POST /v1/payroll/process
// Settles each Active staff: net = salary − otherDeduction − advanceDeducted
// Clears staff.advance by the amount deducted, writes PayrollLine slips,
// and posts one Salaries expense to cash flow.
router.post('/payroll/process', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const b = req.body;
    const month = b.month || new Date().toLocaleString('en', { month: 'long', year: 'numeric' });
    const date  = b.date  || new Date().toISOString().slice(0, 10);

    const active = await prisma.staff.findMany({
      where: { status: 'Active' },
      orderBy: { id: 'asc' },
    });

    const lines = active.map(e => {
      const gross = e.salary || 0;
      const other = e.deduction || 0;
      const advBal = e.advance || 0;
      // Deduct outstanding advance up to remaining pay after other deductions
      const maxAdv = Math.max(0, gross - other);
      const advanceDeducted = Math.min(advBal, maxAdv);
      const net = Math.max(0, gross - other - advanceDeducted);
      return {
        staffId: e.id,
        staffName: e.name,
        position: e.pos || null,
        gross,
        advanceDeducted,
        otherDeduction: other,
        net,
        bank: e.bank || null,
        acc: e.acc || null,
        _prevAdvance: advBal,
      };
    });

    const gross = lines.reduce((s, l) => s + l.gross, 0);
    const advances = lines.reduce((s, l) => s + l.advanceDeducted, 0);
    const otherTot = lines.reduce((s, l) => s + l.otherDeduction, 0);
    const net = lines.reduce((s, l) => s + l.net, 0);

    const run = await prisma.$transaction(async (tx) => {
      const created = await tx.payrollRun.create({
        data: {
          month, date, gross, advances, net, paid: net, status: 'Paid',
          processedById: req.user.id,
          lines: {
            create: lines.map(({ _prevAdvance, ...l }) => l),
          },
        },
        include: { lines: true },
      });

      // Clear deducted advances on each staff row
      for (const line of lines) {
        if (line.advanceDeducted > 0) {
          await tx.staff.update({
            where: { id: line.staffId },
            data: { advance: Math.max(0, line._prevAdvance - line.advanceDeducted) },
          });
          await tx.staffAdvance.create({
            data: {
              staffId: line.staffId,
              date,
              amount: line.advanceDeducted,
              note: `Payroll deduction — ${month}`,
              type: 'repayment',
              createdBy: req.user.id,
            },
          });
        }
      }

      // Cash-flow: salaries outflow
      if (net > 0) {
        const last = await tx.expense.findFirst({
          where: { office: 'SWL' },
          orderBy: [{ date: 'desc' }, { id: 'desc' }],
        });
        const prevBal = last?.balance || 0;
        await tx.expense.create({
          data: {
            date,
            cat: 'Salaries',
            desc: `Payroll ${month} — ${lines.length} staff`,
            amt: net,
            type: 'out',
            office: 'SWL',
            balance: prevBal - net,
            createdById: req.user.id,
          },
        });
      }

      return created;
    });

    await writeAudit(prisma, {
      table: 'payroll_runs', recordId: run.id, action: 'process',
      newValues: { month, gross, advances, otherTot, net, staffCount: lines.length },
      userId: req.user?.id,
    });

    return res.status(201).json({ data: run });
  } catch (e) { next(e); }
});

// GET /v1/payroll/:id/lines — payslip lines for a processed run
router.get('/payroll/:id/lines', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const lines = await prisma.payrollLine.findMany({
      where: { payrollRunId: parseInt(req.params.id) },
      orderBy: { staffId: 'asc' },
    });
    return res.json({ data: lines });
  } catch (e) { next(e); }
});

// ── USERS (settings) ─────────────────────────────────────────
import bcrypt from 'bcryptjs';

// GET /v1/users — only return active users
router.get('/users', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' }
    });
    return res.json({ data: users.map(({ passwordHash, ...u }) => u) });
  } catch (e) { next(e); }
});

// POST /v1/users
router.post('/users', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const b = req.body;
    if (!b.password || String(b.password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    const hash = await bcrypt.hash(b.password, 12);
    const initials = b.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
    const user = await prisma.user.create({
      data: {
        name: b.name, email: b.email, passwordHash: hash,
        role: b.role || 'Operations', branch: b.branch || 'SWL',
        phone: b.phone || null, initials,
      }
    });
    const { passwordHash, ...safe } = user;
    return res.status(201).json({ data: safe });
  } catch (e) { next(e); }
});

// PUT /v1/users/:id
router.put('/users/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const b = req.body;
    const initials = b.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
    const data = { name:b.name, email:b.email, role:b.role, branch:b.branch, phone:b.phone||null, initials, isActive:b.active!==false };
    if (b.password) data.passwordHash = await bcrypt.hash(b.password, 12);
    const user = await prisma.user.update({ where:{id:req.params.id}, data });
    const { passwordHash, ...safe } = user;
    return res.json({ data: safe });
  } catch (e) { next(e); }
});

// DELETE /v1/users/:id — hard delete so user never reappears on reload
router.delete('/users/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    if (req.params.id === req.user.id)
      return res.status(400).json({ error: 'Cannot delete yourself' });
    // Hard delete — remove from DB permanently
    await prisma.user.delete({ where: { id: req.params.id } });
    return res.json({ message: 'User deleted' });
  } catch (e) {
    // If delete fails due to related records, deactivate instead
    try {
      await prisma.user.update({ where: { id: req.params.id }, data: { isActive: false } });
      return res.json({ message: 'User deactivated' });
    } catch (e2) { next(e2); }
  }
});

export default router;
