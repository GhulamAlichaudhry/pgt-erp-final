// Bank installments on PGT's own vehicles (or any other asset bought on a loan).
// The Assets page, the server, company profit, the dashboard alert and the tests all use this file,
// so the rules and the sums can never disagree.
//
// Each installment writes one Cash Flow entry under INSTALLMENT_HEAD. Company profit subtracts that
// head in the month the money was paid (paidOn), the same month Cash Flow shows it in.
import { monthLabel } from './payrollMonth.js';

/** The Cash Flow head every installment is written under. Company profit subtracts it. */
export const INSTALLMENT_HEAD = 'Vehicle Installment';
/** From this day of the month the installment is reminded, and after LATE_DAY it is late. */
export const REMIND_DAY = 10;
export const LATE_DAY = 15;

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const whole = v => (v === '' || v == null ? 0 : Number(String(v).replace(/[,\s]/g, '')));
const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
export const isMonth = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '');
export const nextMonth = ym => {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};
const MAX = 2000000000;

/** Loan details on one asset: a bank with fixed monthly installments, or a person paid any amount on any date. */
export const LOAN_KINDS = ['bank', 'person'];
export const isPerson = loan => loan?.kind === 'person';

/** Loan details on one asset. Returns { error } or { data }. */
export function cleanLoan(b) {
  const kind = b.kind === 'person' ? 'person' : 'bank';
  const person = kind === 'person';
  const bank = text(b.bank, 120);
  if (!bank) return { error: person ? 'Write the name of the person PGT is paying' : 'Write the bank or company the installments are paid to' };
  const monthly = Math.round(whole(b.monthly));
  if (!Number.isFinite(monthly) || monthly < 0 || monthly > MAX || (!person && monthly === 0)) return { error: 'The monthly installment must be a number above 0' };
  const price = Math.round(whole(b.price));
  if (!Number.isFinite(price) || price < 0 || price > MAX || (person && price === 0)) return { error: 'Write the full price agreed with the seller' };
  const months = person ? 0 : whole(b.months);
  if (!Number.isInteger(months) || months < 0 || months > 600) return { error: 'Number of installments must be a whole number from 0 to 600' };
  const loanAmount = person ? 0 : Math.round(whole(b.loanAmount));
  if (!Number.isFinite(loanAmount) || loanAmount < 0 || loanAmount > MAX) return { error: 'The loan amount must be a number from 0' };
  const firstMonth = person ? '' : text(b.firstMonth, 7);
  if (firstMonth && !isMonth(firstMonth)) return { error: 'The first installment month is not a real month' };
  return {
    data: {
      kind, bank, monthly, price: person ? price : 0, months, loanAmount, firstMonth: firstMonth || null,
      payFrom: text(b.payFrom, 120) || null, notes: text(b.notes, 600) || null, closed: !!b.closed,
    },
  };
}

/**
 * One payment. Returns { error } or { data }.
 * To a bank it is the installment for a month. To a person there is no month: the month paid is kept only for sorting.
 * recordOnly: it is already written in Cash Flow by hand, so it is recorded here and no second Cash Flow entry is made.
 */
export function cleanInstallment(b, { today, loan } = {}) {
  const person = isPerson(loan);
  const paidOn = text(b.paidOn, 10);
  if (!isDay(paidOn)) return { error: 'Write the date it was paid' };
  if (paidOn > today) return { error: 'The paid date cannot be in the future' };
  const forMonth = person ? paidOn.slice(0, 7) : text(b.forMonth, 7);
  if (!isMonth(forMonth)) return { error: 'Choose the month this installment is for' };
  if (forMonth > nextMonth(today.slice(0, 7))) return { error: 'That month is too far ahead. Write the month this payment is for' };
  const amount = Math.round(whole(b.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX) return { error: 'The amount must be a number above 0' };
  const kind = person && b.kind === 'down' ? 'down' : 'installment';
  return {
    data: {
      forMonth, paidOn, amount, bank: text(b.bank, 120) || null, extra: person ? false : !!b.extra, kind,
      recordOnly: !!b.recordOnly, note: text(b.note, 300) || null,
    },
  };
}

/** What the Cash Flow entry says, so anyone reading Cash Flow knows which vehicle, and which month or seller, it was. */
export function installmentDesc(asset, { forMonth, extra, kind }, loan) {
  const what = `PGT-${String(asset.id).padStart(3, '0')} ${asset.name}${asset.serial ? ` (${asset.serial})` : ''}`;
  if (isPerson(loan)) return `${kind === 'down' ? 'Down payment' : 'Payment'} to ${loan.bank} · ${what}`;
  return `${extra ? 'Extra payment' : 'Installment'} ${monthLabel(forMonth)} · ${what}`;
}

/** Months that already have their installment (extra payments do not count as a month's installment). */
export const paidMonths = list => new Set((list || []).filter(i => !i.extra).map(i => i.forMonth));

/**
 * How far the loan has got. `left` is only known when the loan amount or the number of installments is known.
 * Uses every payment, extra ones too, because all of them went to the bank.
 */
export function loanProgress(loan, list = []) {
  const paid = list.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  if (isPerson(loan)) {
    const down = list.filter(i => i.kind === 'down').reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const left = Math.max(0, (loan.price || 0) - paid);
    return { paid, down, count: list.filter(i => i.kind !== 'down').length, months: 0, planned: loan.price || 0, left, monthsLeft: null, next: null, finished: loan.closed || (loan.price > 0 && left === 0) };
  }
  const count = paidMonths(list).size;
  const planned = loan?.loanAmount || (loan?.months && loan?.monthly ? loan.months * loan.monthly : 0);
  const months = [...paidMonths(list)].sort();
  const next = months.length ? nextMonth(months.at(-1)) : loan?.firstMonth || null;
  const finished = !!loan && (loan.closed || (loan.months > 0 && count >= loan.months));
  return {
    paid, count, months: loan?.months || 0, planned,
    left: planned ? Math.max(0, planned - paid) : null,
    monthsLeft: loan?.months ? Math.max(0, loan.months - count) : null,
    next: finished ? null : next, finished,
  };
}

/**
 * Whether this month's installment still needs writing: nothing before the 10th, a reminder from the 10th,
 * late after the 15th. Nothing for a finished or closed loan, a loan that starts later, or a month already written.
 */
export function installmentDue(loan, list, today) {
  if (!loan || loan.closed || isPerson(loan)) return null; // a person has no fixed date, so nothing is reminded
  const ym = today.slice(0, 7), day = Number(today.slice(8, 10));
  if (loan.firstMonth && loan.firstMonth > ym) return null;
  if (loanProgress(loan, list).finished) return null;
  if (paidMonths(list).has(ym) || day < REMIND_DAY) return null;
  return { k: day > LATE_DAY ? 'late' : 'due', ym, t: `${monthLabel(ym)} installment not written yet` };
}
