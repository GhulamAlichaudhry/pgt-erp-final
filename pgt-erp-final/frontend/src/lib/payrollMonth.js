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

const SHORT = NAMES.en.map(n => n.slice(0, 3).toLowerCase());

const MONTH_IN_TEXT = new RegExp(`\\b(${[...NAMES.en, ...SHORT, 'sept'].join('|')})\\b[\\s.,'-]*(20\\d\\d)?`, 'i');

/** The month a typed entry names, such as 'Salary for the month of November 2026', 'Oct-2026' or 'October salary'. */
export function namedMonth(e) {
  const m = MONTH_IN_TEXT.exec(e.desc || '');
  if (!m || (!m[2] && m[1] === 'may')) return null; // 'may' is also an ordinary word
  const mm = String(SHORT.indexOf(m[1].slice(0, 3).toLowerCase()) + 1).padStart(2, '0');
  const paid = String(e.date).slice(0, 7);
  const y = Number(paid.slice(0, 4));
  // A salary is paid within a few months of its month. Anything further away is a typing slip.
  return (m[2] ? [m[2]] : [y, y - 1, y + 1]).map(year => `${year}-${mm}`).find(ym => ym >= shiftMonth(paid, -3) && ym <= shiftMonth(paid, 1)) ?? null;
}
export const typedMonth = e => namedMonth(e) ?? String(e.date).slice(0, 7);

/** The day a typed salary counts in the profit: inside the month it names, like a payroll run. */
export const typedSalaryDate = e => salaryDate({ month: typedMonth(e), date: e.date });

/**
 * Two payrolls saved under one month: the first, when it was paid in the opening days,
 * is most likely the salary of the month before.
 */
export function likelyEarlier(runs = []) {
  if (runs.length < 2) return null;
  const first = [...runs].sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
  return Number(String(first.date).slice(8, 10)) <= 15 ? first : null;
}

const group = (list, key) => list.reduce((m, x) => { const k = key(x); return k ? m.set(k, [...(m.get(k) || []), x]) : m; }, new Map());

/**
 * Finished months that had trips but no payroll. For each one:
 * typed = salaries somebody entered in Cash Flow for it, maybe = a payroll that looks like its own but is saved under the next month.
 */
export function payrollGaps({ payroll = [], expenses = [], trips = [], from = '', to = '9999-12-31', today }) {
  const runs = group(payroll, r => monthKey(r.month));
  const typed = group(expenses.filter(e => e.date && isManualSalary(e)), typedMonth);
  const worked = group(trips, t => monthKey(String(t.date || '').slice(0, 7)));
  return [...worked.keys()].filter(ym => {
    const end = monthDays(ym).to;
    // An office that never uses payroll and types every salary by hand has nothing missing.
    return end < today && end >= from && end <= to && !runs.has(ym) && (payroll.length > 0 || !typed.has(ym));
  }).sort().map(ym => ({ ym, typed: typed.get(ym) || [], maybe: likelyEarlier(runs.get(shiftMonth(ym, 1))) }));
}

/**
 * Staff salaries of the months whose payroll is not run yet, as the staff list would pay them.
 * They are taken out of the profit until payroll is run for that month; then the real run replaces them.
 * Salaries typed in Cash Flow for the month already count, so only the rest is added.
 * The running month counts in full from its first day, as the directors' salaries do.
 */
export function salariesDue({ staff = [], payroll = [], expenses = [], trips = [], from = '', to = '9999-12-31', today }) {
  const now = today.slice(0, 7);
  const gaps = payrollGaps({ payroll, expenses, trips, from, to, today }).filter(g => !g.maybe);
  // payrollGaps lists finished months only. The running one joins when the filter covers it from its first day to today.
  if (`${now}-01` >= from && to >= today && !gaps.some(g => g.ym === now)) {
    gaps.push(...payrollGaps({ payroll, expenses, trips, from: `${now}-01`, today: '9999-12-31', to: monthDays(now).to }));
  }
  return gaps.map(({ ym, typed }) => {
    const full = payrollRows({ staff, ym, date: monthDays(ym).to, today }).filter(r => r.include).reduce((sum, r) => sum + r.gross, 0);
    const byHand = typed.reduce((sum, e) => sum + (e.amt || 0), 0);
    return { ym, typed: byHand, full, amount: Math.max(0, full - byHand) };
  });
}

/** One sentence about salariesDue for the profit screens, or '' when every month's payroll is run. */
export function payrollNote(due = [], lang = 'en') {
  const ur = lang === 'ur';
  const rs = v => `Rs ${v.toLocaleString('en-PK')}`;
  const total = (list, k) => list.reduce((s, g) => s + g[k], 0);
  const counted = due.filter(g => g.full > 0), none = due.filter(g => !g.full && !g.typed);
  const months = list => monthsText(list.map(g => g.ym), lang);
  const typed = total(counted, 'typed'), all = rs(total(counted, 'amount') + typed);
  return [
    counted.length && (ur
      ? `${months(counted)} کا پے رول ابھی نہیں چلا۔ تب تک سٹاف لسٹ کے حساب سے ${all} تنخواہ منافع سے کاٹی جا رہی ہے${typed ? `، جس میں کیش فلو میں ہاتھ سے لکھے ${rs(typed)} بھی شامل ہیں` : ''}۔`
      : `Payroll is not run yet for ${months(counted)}. Until then, ${all} of salaries from the staff list is subtracted for ${counted.length > 1 ? 'them' : 'it'}${typed ? ` (${rs(typed)} of it was typed by hand in Cash Flow)` : ''}.`),
    none.length && (ur
      ? `${months(none)} کا پے رول نہیں چلا، اس لیے وہ تنخواہ نہیں کٹی۔`
      : `Payroll was not run for ${months(none)}, so those salaries are not subtracted.`),
  ].filter(Boolean).join(' ');
}

/** 'September, October and November 2026', or a count when there are many. */
export function monthsText(months, lang = 'en') {
  const ur = lang === 'ur';
  const list = [...months].sort();
  if (!list.length) return '';
  if (list.length > 6) return ur ? `${list.length} مہینوں (${monthLabel(list[0], lang)} سے ${monthLabel(list.at(-1), lang)} کے درمیان)` : `${list.length} months between ${monthLabel(list[0])} and ${monthLabel(list.at(-1))}`;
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
 * Everyone payroll could pay for a month, with the amounts it would use. Every amount can be corrected on screen.
 * A past month starts from today's staff and salaries, so inactive staff are listed too (not ticked),
 * and so are people whose joining date is after that month.
 */
export function payrollRows({ staff, advances = [], ym, date, today }) {
  const { from, to } = monthDays(ym);
  const past = ym < today.slice(0, 7);
  return staff.filter(e => e.status === 'Active' || (past && e.status !== 'Deleted')).map(e => {
    const gross = Math.max(0, e.salary || 0);
    const otherDeduction = Math.min(gross, Math.max(0, e.deduction || 0));
    const advanceNow = Math.max(0, e.advance || 0);
    // Part of a balance may have been typed on the staff record, with no date. Nobody can tell from the app which
    // month that part belongs to, so a past month never takes it by itself.
    const recorded = advances.filter(r => r.staffId === e.id).reduce((s, r) => s + (r.type === 'repayment' ? -r.amount : r.amount), 0);
    const advanceOwed = past ? advanceOn(e, advances, date) : advanceNow;
    const undated = past ? Math.min(advanceOwed, Math.max(0, advanceNow - Math.max(0, recorded))) : 0;
    const joined = /^\d{4}-\d{2}-\d{2}/.test(e.joinDate || '') ? e.joinDate.slice(0, 10) : null;
    const joinedLater = past && !!joined && joined > to;
    return {
      staffId: e.id, name: e.name, position: e.pos || '', bank: e.bank || '', acc: e.acc || '', status: e.status,
      include: e.status === 'Active' && !joinedLater,
      joined: joined && joined > from ? joined : null, joinedLater,
      gross, otherDeduction, advanceNow, advanceOwed, undated, advanceDue: advanceOwed - undated,
      advanceDeducted: advanceFor(gross, otherDeduction, advanceOwed - undated),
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
