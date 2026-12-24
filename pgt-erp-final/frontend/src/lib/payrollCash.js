/** Register entries in date order with a running balance worked out afresh, so back-dated and deleted entries stay correct. */
export function withRunningBalance(expenses = [], opening = 0) {
  let run = opening;
  return [...(expenses || [])]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.id) || 0) - (Number(b.id) || 0))
    .map(e => { run += e.type === 'in' ? (e.amt || 0) : -(e.amt || 0); return { ...e, balance: run }; });
}

/** Money paid out under a head, less any money returned to it. */
export const paidOut = (entries = []) => entries.reduce((s, e) => s + (e.type === 'in' ? -(e.amt || 0) : (e.amt || 0)), 0);

// Processing payroll already posts one Salaries expense, so that run must not
// be added to cash flow a second time. Returns only the runs with no matching
// expense (for example, one processed a moment ago or before the last reload).
export function payrollRunsNotInExpenses(payroll = [], expenses = []) {
  const posted = expenses.filter(e => e.type !== 'in' && e.cat === 'Salaries' && String(e.desc || '').startsWith('Payroll '));
  const used = new Set();
  return payroll.filter(run => {
    const amount = run.paid || run.net || 0;
    const i = posted.findIndex((e, idx) => !used.has(idx) && e.date === run.date && (e.amt || 0) === amount
      && String(e.desc).startsWith(`Payroll ${run.month} `));
    if (i === -1) return true;
    used.add(i);
    return false;
  });
}
