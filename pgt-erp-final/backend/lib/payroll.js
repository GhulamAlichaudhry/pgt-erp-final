/** Running payroll for this month or a past one, and taking a wrong run back. */
import { addDays, cleanDate } from './agent/dates.js';
import { isManualSalary, likelyEarlier, monthDays, monthKey, monthLabel, namedMonth, payrollRows, settleLines, shiftMonth } from '../../frontend/src/lib/payrollMonth.js';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const nice = iso => `${Number(iso.slice(8))} ${monthLabel(iso.slice(0, 7))}`;

/** The month and the paid date asked for. This month is paid today; a past month on its last day. */
export function payrollPeriod({ month, date }, today) {
  const thisMonth = today.slice(0, 7);
  const ym = monthKey(month || thisMonth);
  if (!ym) throw fail('Choose the payroll month');
  if (ym > thisMonth) throw fail(`${monthLabel(ym)} has not started yet`);
  const { from, to } = monthDays(ym);
  const paid = cleanDate(date) ?? (ym === thisMonth ? today : to);
  // One day of room, because a phone abroad can already be on tomorrow's date.
  if (paid === false || paid < from || paid > addDays(today, 1)) throw fail(`The paid date must be between ${nice(from)} and today`);
  return { ym, month: monthLabel(ym), date: paid, from, to, past: ym < thisMonth };
}

/** What running payroll for this period would pay, and anything that should be checked first. */
export async function payrollPlan(db, period, today) {
  const staff = await db.staff.findMany({ where: { status: { not: 'Deleted' } }, orderBy: { id: 'asc' } });
  const advances = period.past ? await db.staffAdvance.findMany({ select: { staffId: true, date: true, amount: true, type: true } }) : [];
  const runs = await db.payrollRun.findMany({ select: { id: true, month: true, date: true, gross: true, net: true } });
  // Salaries are often entered by hand in the first days of the next month.
  // An entry that names its month belongs to that month, whatever its date.
  const until = addDays(period.to, 15);
  const typed = (await db.expense.findMany({
    where: { cat: 'Salaries' }, select: { id: true, date: true, desc: true, amt: true, type: true, cat: true }, orderBy: [{ date: 'asc' }, { id: 'asc' }],
  })).filter(e => { const named = namedMonth(e); return isManualSalary(e) && (named ? named === period.ym : e.date >= period.from && e.date <= until); });
  const next = shiftMonth(period.ym, 1);
  return {
    ...period, today,
    done: runs.find(r => monthKey(r.month) === period.ym) || null,
    maybe: likelyEarlier(runs.filter(r => monthKey(r.month) === next)),
    rows: payrollRows({ staff, advances, ym: period.ym, date: period.date, today }),
    typed: typed.map(({ id, date, desc, amt }) => ({ id, date, desc: desc || '', amt })),
  };
}

const lock = tx => tx.$executeRaw`SELECT pg_advisory_xact_lock(724001)`;
const TX = { timeout: 30000, maxWait: 10000 };

export async function runPayroll(prisma, body, { today, userId }) {
  const period = payrollPeriod(body, today);
  return prisma.$transaction(async tx => {
    // One run per month. The lock makes a second click wait, then see the first run.
    await lock(tx);
    const plan = await payrollPlan(tx, period, today);
    if (plan.done) throw fail(`Payroll for ${period.month} was already processed on ${plan.done.date}`, 409);
    let lines;
    try { lines = settleLines(plan.rows, body.lines); } catch (e) { throw fail(e.message); }
    const total = pick => lines.reduce((s, l) => s + l[pick], 0);
    const [gross, advances, net] = [total('gross'), total('advanceDeducted'), total('net')];
    const { month, date } = period;

    const run = await tx.payrollRun.create({
      data: { month, date, gross, advances, net, paid: net, status: 'Paid', processedById: userId, lines: { create: lines } },
      include: { lines: true },
    });

    for (const line of lines.filter(l => l.advanceDeducted > 0)) {
      const { count } = await tx.staff.updateMany({
        where: { id: line.staffId, advance: { gte: line.advanceDeducted } },
        data: { advance: { decrement: line.advanceDeducted } },
      });
      if (!count) throw fail(`${line.staffName}: the advance balance has just changed. Close the window and open it again.`, 409);
      await tx.staffAdvance.create({
        data: { staffId: line.staffId, date, amount: line.advanceDeducted, note: `Payroll deduction — ${month}`, type: 'repayment', createdBy: userId },
      });
    }

    if (net > 0) {
      const last = await tx.expense.findFirst({ where: { office: 'SWL', date: { lte: date } }, orderBy: [{ date: 'desc' }, { id: 'desc' }] });
      await tx.expense.create({
        data: {
          date, cat: 'Salaries', desc: `Payroll ${month} — ${lines.length} staff`, amt: net,
          type: 'out', office: 'SWL', balance: (last?.balance || 0) - net, createdById: userId,
        },
      });
    }
    return { run, past: period.past, otherDeductions: total('otherDeduction') };
  }, TX);
}

/** Takes a run back completely: its salaries, its Cash Flow entry and the advances it recovered. */
export async function undoPayroll(prisma, id) {
  return prisma.$transaction(async tx => {
    await lock(tx);
    const run = await tx.payrollRun.findUnique({ where: { id }, include: { lines: true } });
    if (!run) throw fail('This payroll was already removed', 404);
    const restored = [];
    for (const line of run.lines.filter(l => l.advanceDeducted > 0)) {
      const record = await tx.staffAdvance.findFirst({
        where: { staffId: line.staffId, type: 'repayment', date: run.date, amount: line.advanceDeducted, note: `Payroll deduction — ${run.month}` },
      });
      if (!record) continue; // taken back by hand earlier, so it must not be given back twice
      await tx.staffAdvance.delete({ where: { id: record.id } });
      const { count } = await tx.staff.updateMany({ where: { id: line.staffId }, data: { advance: { increment: line.advanceDeducted } } });
      if (count) restored.push({ staffId: line.staffId, amount: line.advanceDeducted });
    }
    const posted = await tx.expense.findMany({ where: { cat: 'Salaries', desc: { startsWith: `Payroll ${run.month} ` } }, orderBy: { id: 'desc' } });
    const cash = posted.find(e => e.type === 'out' && e.date === run.date && e.amt === run.net);
    if (cash) await tx.expense.delete({ where: { id: cash.id } });
    await tx.payrollLine.deleteMany({ where: { payrollRunId: id } });
    await tx.payrollRun.delete({ where: { id } });
    // An entry somebody has edited by hand is left alone; the screen says so.
    return { run, restored, expenseId: cash?.id ?? null, cashLeft: !cash && posted.length > 0 };
  }, TX);
}

/** Moves a saved payroll to the month it was really for. The amounts and the paid date stay as they are. */
export async function movePayroll(prisma, id, value, today) {
  const ym = monthKey(value);
  if (!ym) throw fail('Choose the payroll month');
  if (ym > today.slice(0, 7)) throw fail(`${monthLabel(ym)} has not started yet`);
  return prisma.$transaction(async tx => {
    await lock(tx);
    const run = await tx.payrollRun.findUnique({ where: { id } });
    if (!run) throw fail('This payroll was already removed', 404);
    const month = monthLabel(ym);
    if (run.date < monthDays(ym).from) throw fail(`This payroll was paid on ${nice(run.date)}, before ${month} began`);
    const others = await tx.payrollRun.findMany({ where: { id: { not: id } }, select: { month: true } });
    if (others.some(r => monthKey(r.month) === ym)) throw fail(`${month} already has its own payroll`, 409);
    await tx.payrollRun.update({ where: { id }, data: { month } });
    // Its cash entry and advance records carry the month in their text, and undo looks for that text.
    const cash = await tx.expense.findFirst({ where: { cat: 'Salaries', type: 'out', date: run.date, amt: run.net, desc: { startsWith: `Payroll ${run.month} ` } }, orderBy: { id: 'desc' } });
    const desc = cash ? cash.desc.replace(`Payroll ${run.month} `, `Payroll ${month} `) : null;
    if (cash) await tx.expense.update({ where: { id: cash.id }, data: { desc } });
    await tx.staffAdvance.updateMany({ where: { type: 'repayment', date: run.date, note: `Payroll deduction — ${run.month}` }, data: { note: `Payroll deduction — ${month}` } });
    return { id, month, was: run.month, expenseId: cash?.id ?? null, desc };
  }, TX);
}
