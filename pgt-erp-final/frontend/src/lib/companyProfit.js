import { paidOut } from './payrollCash.js';
import { salaryDate, typedSalaryDate } from './payrollMonth.js';
import { INSTALLMENT_HEAD } from './installments.js';
import { REPAIR_HEAD } from './adminFunds.js';

// Daily running costs of the office. These are subtracted from profit.
export const OFFICE_EXPENSES = ['Guest & Mess', 'Stationery', 'Courier', 'Travelling', 'Computer', 'Office Rent', 'Cleaning', 'Utilities', 'Fuel', 'Bank Charges'];

// Directors' drawings are the directors' salaries. These are subtracted too.
export const DIRECTOR_PAY = ['Drawing - Faiz Ahmed Faiz', 'Drawing - Muhammad Awais Ch'];

// Bank installments on PGT's own vehicles, written from Asset Management. Subtracted in the month paid.
export const LOAN_PAYMENTS = [INSTALLMENT_HEAD];

// Shown under the profit but NOT subtracted until the CEO decides.
export const HELD_EXPENSES = ['Home / Utility Bills', 'Charity / Zakat', 'Mehar Yasin Medical Camp', 'Other'];

const byHead = (heads, entries) => heads
  .map(cat => ({ cat, amount: paidOut(entries.filter(e => e.cat === cat)) }))
  .filter(r => r.amount !== 0);

/**
 * Company profit = trip profit − salaries − directors' salaries − office expenses − vehicle installments.
 * Vehicle installments are the whole amount paid to the bank (loan and markup together), in the month paid.
 * Salaries = gross pay of the payroll runs, plus any Salaries entry typed in by hand.
 * A run counts in the month the staff worked, even if it was paid a few days into the next month,
 * and so does a typed salary that names its month.
 * `due` is what salariesDue returns: salaries of months whose payroll is not run yet. They count too.
 * The expense that payroll posts for itself is skipped, so no salary counts twice.
 * Staff advances are not a cost: payroll recovers them out of gross pay.
 */
export function companyProfit({ tripProfit = 0, payroll = [], expenses = [], due = [], inPeriod = () => true }) {
  const runs = (payroll || []).filter(r => r.date && inPeriod(salaryDate(r)));
  const entries = (expenses || []).filter(e => e.date && inPeriod(e.date));
  const manualSalaries = paidOut((expenses || []).filter(e => e.date && e.cat === 'Salaries' && !String(e.desc || '').startsWith('Payroll ') && inPeriod(typedSalaryDate(e))));
  const recorded = runs.reduce((s, r) => s + (r.gross || 0), 0) + manualSalaries;
  const dueSalaries = due.reduce((s, g) => s + g.amount, 0);
  const salaries = recorded + dueSalaries;
  const officeRows = byHead([...OFFICE_EXPENSES, REPAIR_HEAD], entries);
  const directorRows = byHead(DIRECTOR_PAY, entries);
  const directors = directorRows.reduce((s, r) => s + r.amount, 0);
  const heldRows = byHead(HELD_EXPENSES, entries);
  const office = officeRows.reduce((s, r) => s + r.amount, 0);
  const loans = paidOut(entries.filter(e => LOAN_PAYMENTS.includes(e.cat)));
  const costs = salaries + directors + office + loans;
  return { tripProfit, runs: runs.length, manualSalaries, recorded, dueSalaries, dueMonths: due.filter(g => g.amount > 0).map(g => g.ym), salaries, directors, directorRows, office, officeRows, loans, costs, heldRows, held: heldRows.reduce((s, r) => s + r.amount, 0), net: tripProfit - costs };
}
