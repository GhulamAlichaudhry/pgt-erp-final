// routes/finance.js
import { Router } from 'express';
import { prisma }  from '../server.js';
import { Prisma } from '@prisma/client';
import { authenticate, requireRole, superAdminOnly } from '../middleware/auth.js';
import { checkSmallAmount } from '../lib/dataChecks.js';
import { movePayroll, payrollPeriod, payrollPlan, runPayroll, undoPayroll } from '../lib/payroll.js';
import { todayIn } from '../lib/agent/dates.js';
import { nextEmployeeId } from '../lib/staffId.js';
import { writeAudit } from '../lib/audit.js';
import { LIMITED, cleanLimits, mayUseHead } from '../../frontend/src/lib/limits.js';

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
    // A limited user sees only their own heads, and no running balance of the office cash.
    if (req.limits) {
      where.cat = { in: req.limits.expenses.heads };
      // Fund-backed entries are visible only to their custodian and Accounts.
      where.adminFundEntry = null;
    }
    const expenses = await prisma.expense.findMany({
      where, orderBy: { date: 'asc' }
    });
    return res.json({ data: req.limits ? expenses.map(limitedExpense) : expenses });
  } catch (e) { next(e); }
});

// POST /v1/expenses
router.post('/expenses', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const b = req.body;
    if (req.limits) {
      if (!mayUseHead(req.limits, b.cat)) return res.status(403).json({ error: `Your account cannot add entries under ${b.cat || 'this head'}` });
      b.type = 'out'; // a limited user writes money paid out, never money received
    }
    const amount = parseInt(b.amt) || 0;
    if (amount <= 0) return res.status(400).json({ error: 'Write an amount above zero' });
    checkSmallAmount(amount, b.confirmSmall);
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
          bank:    String(b.bank || '').trim().slice(0, 120) || null,
          balance: newBal,
          createdById: req.user.id,
        }
      });
    });
    return res.status(201).json({ data: req.limits ? limitedExpense(expense) : expense });
  } catch (e) { next(e); }
});

// What a limited user is shown of an entry: no running balance of the office cash.
function limitedExpense({ balance, ...e }) { return e; }

// DELETE /v1/expenses/:id
router.delete('/expenses/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id) || 0;
    // A vehicle installment is deleted from its vehicle, so the installment and this entry always go together.
    const installment = await prisma.assetInstallment.findUnique({ where: { expenseId: id }, select: { assetId: true } });
    if (installment) {
      return res.status(409).json({ error: `This is a vehicle installment. Delete it from PGT-${String(installment.assetId).padStart(3, '0')} in Asset Management, so the installment and this entry go together.` });
    }
    const funded = await prisma.adminFundEntry.findUnique({where:{expenseId:id},select:{id:true}});
    if (funded) return res.status(409).json({error:'This entry belongs to Administrative Funds. Accounts must use an audited reversal there.'});
    await prisma.expense.delete({ where: { id } });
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

// ── PAYROLL ────────────────────────────────────────────────────

// GET /v1/payroll/history
router.get('/payroll/history', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const runs = await prisma.payrollRun.findMany({ orderBy: [{ date: 'desc' }, { id: 'desc' }], include: { _count: { select: { lines: true } } } });
    return res.json({ data: runs.map(({ _count, ...run }) => ({ ...run, staffCount: _count.lines })) });
  } catch (e) { next(e); }
});

// GET /v1/payroll/preview?month=2026-09&date=2026-09-30
// What running that month would pay. Nothing is saved.
router.get('/payroll/preview', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const today = todayIn();
    return res.json({ data: await payrollPlan(prisma, payrollPeriod(req.query, today), today) });
  } catch (e) { next(e); }
});

// POST /v1/payroll/process { month, date, lines? }
// Pays each person: net = salary − other deduction − advance recovered.
// Writes the slips, lowers the advances, and posts one Salaries expense to cash flow on the paid date.
// Without lines, everyone active is paid the salary on their staff record.
router.post('/payroll/process', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const { run, past, otherDeductions } = await runPayroll(prisma, req.body || {}, { today: todayIn(), userId: req.user.id });
    await writeAudit(prisma, {
      table: 'payroll_runs', recordId: run.id, action: 'process',
      newValues: { month: run.month, date: run.date, gross: run.gross, advances: run.advances, otherTot: otherDeductions, net: run.net, staffCount: run.lines.length, pastMonth: past },
      userId: req.user?.id,
    });
    return res.status(201).json({ data: { ...run, staffCount: run.lines.length } });
  } catch (e) { next(e); }
});

// PATCH /v1/payroll/:id { month } — moves a payroll that was saved under the wrong month
router.patch('/payroll/:id', superAdminOnly, async (req, res, next) => {
  try {
    const moved = await movePayroll(prisma, parseInt(req.params.id) || 0, req.body?.month, todayIn());
    await writeAudit(prisma, { table: 'payroll_runs', recordId: moved.id, action: 'change_month', oldValues: { month: moved.was }, newValues: { month: moved.month }, userId: req.user?.id });
    return res.json({ data: moved });
  } catch (e) { next(e); }
});

// DELETE /v1/payroll/:id — takes a wrong run back, with its cash entry and recovered advances
router.delete('/payroll/:id', superAdminOnly, async (req, res, next) => {
  try {
    const { run, ...result } = await undoPayroll(prisma, parseInt(req.params.id) || 0);
    await writeAudit(prisma, { table: 'payroll_runs', recordId: run.id, action: 'undo', oldValues: run, userId: req.user?.id });
    return res.json({ data: { id: run.id, month: run.month, ...result } });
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

/** Only a Super Admin may create, change or remove a Super Admin account. */
async function assertMayManage(req, targetId, newRole) {
  if (req.user.role === 'Super Admin') return;
  const target = targetId ? await prisma.user.findUnique({ where: { id: targetId } }) : null;
  if (newRole === 'Super Admin' || target?.role === 'Super Admin') {
    const err = new Error('Only a Super Admin can manage Super Admin accounts');
    err.status = 403;
    throw err;
  }
}
// The settings screen reads `active`; without it every user looked inactive and could not be disabled.
const publicUser = ({ passwordHash, ...u }) => ({ ...u, active: u.isActive });
// Limits are kept only for a limited user, and such a user must be given at least one page.
function limitsFor(b) {
  if (b.role !== LIMITED) return Prisma.DbNull;
  const limits = cleanLimits(b.limits);
  if (!limits) {
    const err = new Error('Tick at least one Cash Flow head, one trip province, Vendors, Administrative Funds or Receive Payments for a Limited Entry user');
    err.status = 400;
    throw err;
  }
  return limits;
}
const cleanEmail = e => String(e || '').trim().toLowerCase(); // sign-in looks up the lower-case address

// GET /v1/users — disabled users are listed too, so they can be enabled again
router.get('/users', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }]
    });
    return res.json({ data: users.map(publicUser) });
  } catch (e) { next(e); }
});

// POST /v1/users
router.post('/users', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const b = req.body;
    if (!b.password || String(b.password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    await assertMayManage(req, null, b.role);
    const hash = await bcrypt.hash(b.password, 12);
    const initials = b.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
    const user = await prisma.user.create({
      data: {
        name: b.name, email: cleanEmail(b.email), passwordHash: hash,
        role: b.role || 'Operations', branch: b.branch || 'SWL',
        phone: b.phone || null, initials,
        limits: limitsFor(b),
      }
    });
    const safe = publicUser(user);
    return res.status(201).json({ data: safe });
  } catch (e) { next(e); }
});

// PUT /v1/users/:id
router.put('/users/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    const b = req.body;
    await assertMayManage(req, req.params.id, b.role);
    if (b.password && String(b.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (req.params.id === req.user.id && (b.active === false || b.role !== req.user.role)) {
      return res.status(400).json({ error: 'You cannot disable your own account or change your own role' });
    }
    const initials = b.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
    const data = { name:b.name, email:cleanEmail(b.email), role:b.role, branch:b.branch, phone:b.phone||null, initials, isActive:b.active!==false, limits:limitsFor(b) };
    if (b.password) data.passwordHash = await bcrypt.hash(b.password, 12);
    const user = await prisma.user.update({ where:{id:req.params.id}, data });
    const safe = publicUser(user);
    return res.json({ data: safe });
  } catch (e) { next(e); }
});

// DELETE /v1/users/:id — hard delete so user never reappears on reload
router.delete('/users/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    await assertMayManage(req, req.params.id);
  } catch (e) { return next(e); }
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
