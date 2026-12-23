// Payroll months: which month a salary belongs to, and what running a past month would pay.
// The server uses the same file, so the screen and the saved figures always agree.

const NAMES = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ur: ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'],
};
const monthName = (ym, lang) => NAMES[lang === 'ur' ? 'ur' : 'en'][Number(ym.slice(5, 7)) - 1];

/** '2026-09' -> 'September 2026', the form saved with every payroll run. */
export const monthLabel = (ym, lang = 'en') => `${monthName(ym, lang)} ${ym.slice(0, 4)}`;

/** 'September 2026' or '2026-09' -> '2026-09'. Anything else -> null. */
export function monthKey(value) {
  const text = String(value ?? '').trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) return text;
  const m = /^([A-Za-z]+)\s+(\d{4})$/.exec(text);
  const i = m ? NAMES.en.findIndex(n => n.toLowerCase() === m[1].toLowerCase()) : -1;
  return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, '0')}`;
}

export function monthDays(ym) {
  const [y, m] = ym.split('-').map(Number);
  return { from: `${ym}-01`, to: `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` };
}

export function shiftMonth(ym, by) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/**
 * The day a salary counts in the profit. It always falls in the month the staff worked,
 * even when the money was paid in the first days of the next month. Cash flow uses the paid date.
 */
export function salaryDate(run) {
  const ym = monthKey(run.month);
  if (!ym || !run.date) return run.date;
  const { from, to } = monthDays(ym);
  return run.date < from ? from : run.date > to ? to : run.date;
}

/** Salary entries typed into Cash Flow by hand, not the one payroll posts for itself. */
export const isManualSalary = e => e.type !== 'in' && e.cat === 'Salaries' && !String(e.desc || '').startsWith('Payroll ');

/** Finished months that had trips but no salaries at all, so their profit looks too high. */
export function missingPayrollMonths({ payroll = [], expenses = [], trips = [], from = '', to = '9999-12-31', today }) {
  const covered = new Set(payroll.map(r => monthKey(r.month)).filter(Boolean));
  for (const e of expenses) if (e.date && isManualSalary(e)) covered.add(e.date.slice(0, 7));
  const worked = new Set(trips.map(t => monthKey(String(t.date || '').slice(0, 7))).filter(Boolean));
  return [...worked].filter(ym => {
    const end = monthDays(ym).to;
    return end < today && end >= from && end <= to && !covered.has(ym);
  }).sort();
}

/** 'September, October and November 2026', or a count when there are many. */
export function monthsText(months, lang = 'en') {
  const ur = lang === 'ur';
  const list = [...months].sort();
  if (!list.length) return '';
  if (list.length > 3) return ur ? `${list.length} مہینوں (${monthLabel(list[0], lang)} سے ${monthLabel(list.at(-1), lang)} کے درمیان)` : `${list.length} months between ${monthLabel(list[0])} and ${monthLabel(list.at(-1))}`;
  const oneYear = new Set(list.map(m => m.slice(0, 4))).size === 1;
  const names = list.map((m, i) => (oneYear && i < list.length - 1 ? monthName(m, lang) : monthLabel(m, lang)));
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(ur ? '، ' : ', ')} ${ur ? 'اور' : 'and'} ${names.at(-1)}`;
}

/**
 * The advance a person still owed on a past day: today's balance with everything recorded
 * after that day taken back out. Never more than is owed now, because the rest is already settled.
 */
export function advanceOn(person, records, date) {
  const now = person.advance || 0;
  const later = records.filter(r => r.staffId === person.id && r.date > date)
    .reduce((s, r) => s + (r.type === 'repayment' ? r.amount : -r.amount), 0);
  return Math.min(now, Math.max(0, now + later));
}

/** The advance to recover from one salary: as much as is owed, but never below zero pay. */
export const advanceFor = (gross, other, owed) => Math.min(owed, Math.max(0, gross - other));

/**
 * Everyone payroll could pay for a month, with the amounts it would use.
 * A past month starts from today's staff and salaries, so inactive staff are listed too (not ticked),
 * and so are people whose joining date is after that month.
 */
export function payrollRows({ staff, advances = [], ym, date, today }) {
  const { from, to } = monthDays(ym);
  const past = ym < today.slice(0, 7);
  return staff.filter(e => e.status === 'Active' || (past && e.status !== 'Deleted')).map(e => {
    const gross = Math.max(0, e.salary || 0);
    const otherDeduction = Math.min(gross, Math.max(0, e.deduction || 0));
    const advanceOwed = past ? advanceOn(e, advances, date) : Math.max(0, e.advance || 0);
    const joined = /^\d{4}-\d{2}-\d{2}/.test(e.joinDate || '') ? e.joinDate.slice(0, 10) : null;
    const joinedLater = past && !!joined && joined > to;
    return {
      staffId: e.id, name: e.name, position: e.pos || '', bank: e.bank || '', acc: e.acc || '', status: e.status,
      include: e.status === 'Active' && !joinedLater,
      joined: past && joined && joined > from ? joined : null, joinedLater,
      gross, otherDeduction, advanceNow: Math.max(0, e.advance || 0), advanceOwed, advanceDeducted: advanceFor(gross, otherDeduction, advanceOwed),
    };
  });
}

const whole = v => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 100000000 && v !== '' && v !== null ? Number(v) : null);

/** Checks the amounts chosen on screen. Without a choice, everyone ticked by default is paid. */
export function settleLines(rows, chosen) {
  const picked = chosen === undefined || chosen === null ? rows.filter(r => r.include) : chosen;
  if (!Array.isArray(picked) || !picked.length) throw new Error('Choose at least one staff member');
  const byId = new Map(rows.map(r => [r.staffId, r]));
  const seen = new Set();
  return picked.map(p => {
    const row = byId.get(p?.staffId);
    if (!row) throw new Error('A staff member in this list was removed. Close the window and open it again.');
    if (seen.has(row.staffId)) throw new Error(`${row.name} is in the list twice`);
    seen.add(row.staffId);
    const [gross, otherDeduction, advanceDeducted] = [p.gross, p.otherDeduction, p.advanceDeducted].map(whole);
    if (gross === null || otherDeduction === null || advanceDeducted === null) throw new Error(`${row.name}: enter whole amounts of zero or more`);
    if (otherDeduction + advanceDeducted > gross) throw new Error(`${row.name}: the deductions are more than the salary`);
    if (advanceDeducted > row.advanceNow) throw new Error(`${row.name}: only Rs ${row.advanceNow.toLocaleString('en-PK')} of advance is owed`);
    return { staffId: row.staffId, staffName: row.name, position: row.position || null, gross, advanceDeducted, otherDeduction, net: gross - otherDeduction - advanceDeducted, bank: row.bank || null, acc: row.acc || null };
  });
}
