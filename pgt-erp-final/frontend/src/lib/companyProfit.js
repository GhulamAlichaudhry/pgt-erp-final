import { paidOut } from './payrollCash.js';
import { salaryDate } from './payrollMonth.js';

// Daily running costs of the office. These are subtracted from profit.
export const OFFICE_EXPENSES = ['Guest & Mess', 'Stationery', 'Courier', 'Travelling', 'Computer', 'Office Rent', 'Cleaning', 'Utilities', 'Fuel', 'Bank Charges'];

// Directors' drawings are the directors' salaries. These are subtracted too.
export const DIRECTOR_PAY = ['Drawing - Faiz Ahmed Faiz', 'Drawing - Muhammad Awais Ch'];

// Shown under the profit but NOT subtracted until the CEO decides.
export const HELD_EXPENSES = ['Home / Utility Bills', 'Charity / Zakat', 'Mehar Yasin Medical Camp', 'Other'];

const byHead = (heads, entries) => heads
  .map(cat => ({ cat, amount: paidOut(entries.filter(e => e.cat === cat)) }))
  .filter(r => r.amount !== 0);

/**
 * Company profit = trip profit − salaries − directors' salaries − office expenses.
 * Salaries = gross pay of the payroll runs, plus any Salaries entry typed in by hand.
 * A run counts in the month the staff worked, even if it was paid a few days into the next month.
 * The expense that payroll posts for itself is skipped, so no salary counts twice.
 * Staff advances are not a cost: payroll recovers them out of gross pay.
 */
export function companyProfit({ tripProfit = 0, payroll = [], expenses = [], inPeriod = () => true }) {
  const runs = (payroll || []).filter(r => r.date && inPeriod(salaryDate(r)));
  const entries = (expenses || []).filter(e => e.date && inPeriod(e.date));
  const manualSalaries = paidOut(entries.filter(e => e.cat === 'Salaries' && !String(e.desc || '').startsWith('Payroll ')));
  const salaries = runs.reduce((s, r) => s + (r.gross || 0), 0) + manualSalaries;
  const officeRows = byHead(OFFICE_EXPENSES, entries);
  const directorRows = byHead(DIRECTOR_PAY, entries);
  const directors = directorRows.reduce((s, r) => s + r.amount, 0);
  const heldRows = byHead(HELD_EXPENSES, entries);
  const office = officeRows.reduce((s, r) => s + r.amount, 0);
  return { tripProfit, runs: runs.length, manualSalaries, salaries, directors, directorRows, office, officeRows, costs: salaries + directors + office, heldRows, held: heldRows.reduce((s, r) => s + r.amount, 0), net: tripProfit - salaries - directors - office };
}
