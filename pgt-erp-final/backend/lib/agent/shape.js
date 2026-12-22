import { BILLED_STATUSES, computeClientBalance, computeVendorBalance, tripClientBilled, tripVendorOwed } from '../balances.js';
import { findTripAnomalies } from '../insights.js';
import { isLowMarginTrip } from '../../../frontend/src/lib/insights.js';
import { daysBetween, signedDays } from './dates.js';
import { pkr, untrustedText } from './text.js';

export { isLowMarginTrip };

export function bucketFor(days) {
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  return '90+';
}

export function emptyBuckets() {
  return { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
}

/**
 * A date is usable for aging only when it is a real day from 2001 onward and not in the future.
 * Year 2000 and epoch dates are treated as placeholders, not as 9,000-day debts.
 */
export function classifyAgeDate(date, today) {
  const text = String(date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return { ok: false, date: text || null, reason: 'Date is missing or not YYYY-MM-DD.' };
  }
  const [y, m, d] = text.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return { ok: false, date: text, reason: 'Date is not a real calendar day.' };
  }
  if (text < '2001-01-01') {
    return {
      ok: false,
      date: text,
      reason: 'Date is before 2001 (year 2000 or an epoch placeholder) and was not used for aging.',
    };
  }
  if (signedDays(today, text) > 1) {
    return { ok: false, date: text, reason: 'Date is in the future and was not used for aging.' };
  }
  return { ok: true, date: text };
}

/** Oldest-first allocation of receipts. Opening balance has no stored date, so it is not given one. */
export function fifoOpen({ openingBalance = 0, invoices = [], paymentsTotal = 0 }) {
  const items = [];
  if (openingBalance > 0) {
    items.push({
      date: '',
      undated: true,
      amount: openingBalance,
      ref: 'Opening balance',
      reason: 'Opening balance has no date on the client or vendor record.',
    });
  }
  for (const inv of invoices) {
    if ((inv.amount || 0) > 0) items.push(inv);
  }
  items.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.ref).localeCompare(String(b.ref)));
  // A negative opening balance is money already held for the party, so it settles bills first.
  let credit = Math.max(0, paymentsTotal - Math.min(0, openingBalance));
  const open = [];
  for (const item of items) {
    const amount = item.amount;
    if (credit >= amount) {
      credit -= amount;
      continue;
    }
    const left = amount - credit;
    credit = 0;
    if (left > 0) open.push({ ...item, amount: left });
  }
  return open;
}

function openBuckets(open, today) {
  const buckets = emptyBuckets();
  let oldestDays = null;
  let undatedAmount = 0;
  const dateIssues = [];
  for (const item of open) {
    if (item.undated) {
      undatedAmount += item.amount;
      dateIssues.push({
        ref: item.ref,
        date: null,
        amount: item.amount,
        reason: item.reason,
      });
      continue;
    }
    const check = classifyAgeDate(item.date, today);
    if (!check.ok) {
      undatedAmount += item.amount;
      dateIssues.push({
        ref: item.ref,
        date: check.date,
        amount: item.amount,
        reason: check.reason,
      });
      continue;
    }
    const days = daysBetween(check.date, today);
    if (oldestDays == null || days > oldestDays) oldestDays = days;
    buckets[bucketFor(days)] += item.amount;
  }
  return { buckets, oldestDays, undatedAmount, dateIssues };
}

export function rankBy(rows, sort = 'balance') {
  const copy = [...rows];
  if (sort === 'oldest') {
    copy.sort((a, b) => (b.oldestDays ?? -1) - (a.oldestDays ?? -1) || b.balance - a.balance);
  } else {
    copy.sort((a, b) => b.balance - a.balance || String(a.name).localeCompare(String(b.name)));
  }
  return copy;
}

export function ageClients({ clients = [], trips = [], payments = [], today }) {
  const rows = [];
  for (const client of clients) {
    const mine = payments.filter(p => p.clientId === client.id && p.partyType !== 'vendor');
    const live = computeClientBalance(client, trips, mine);
    if (live <= 0) continue;
    const invoices = trips
      .filter(t => t.client === client.name && BILLED_STATUSES.includes(t.status))
      .map(t => ({
        date: String(t.date || '').slice(0, 10),
        amount: tripClientBilled(t),
        ref: t.id != null ? `Trip ${t.id}${t.builty ? ` builty ${untrustedText(t.builty, 24)}` : ''}` : (untrustedText(t.builty, 40) || 'Trip'),
      }));
    const paid = mine.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const open = fifoOpen({
      openingBalance: client.ob || 0,
      invoices,
      paymentsTotal: paid,
    });
    const aged = openBuckets(open, today);
    rows.push({
      id: client.id,
      name: untrustedText(client.name, 120),
      balance: live,
      creditDays: client.creditDays || 30,
      oldestDays: aged.oldestDays,
      undatedAmount: aged.undatedAmount,
      dateIssues: aged.dateIssues,
      buckets: aged.buckets,
      phone: untrustedText(client.phone, 30),
    });
  }
  return rankBy(rows, 'oldest');
}

export function ageVendors({ vendors = [], trips = [], payments = [], today }) {
  const rows = [];
  for (const vendor of vendors) {
    const mine = payments.filter(p => p.vendorId === vendor.id);
    const live = computeVendorBalance(vendor, trips, mine);
    if (live <= 0) continue;
    const invoices = trips
      .filter(t => t.broker === vendor.name && BILLED_STATUSES.includes(t.status))
      .map(t => ({
        date: String(t.date || '').slice(0, 10),
        amount: tripVendorOwed(t),
        ref: t.id != null ? `Trip ${t.id}${t.builty ? ` builty ${untrustedText(t.builty, 24)}` : ''}` : (untrustedText(t.builty, 40) || 'Trip'),
      }));
    const paid = mine.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const open = fifoOpen({ openingBalance: vendor.ob || 0, invoices, paymentsTotal: paid });
    const aged = openBuckets(open, today);
    rows.push({
      id: vendor.id,
      name: untrustedText(vendor.name, 120),
      balance: live,
      oldestDays: aged.oldestDays,
      undatedAmount: aged.undatedAmount,
      dateIssues: aged.dateIssues,
      buckets: aged.buckets,
    });
  }
  return rankBy(rows, 'balance');
}

export function bucketTotals(rows) {
  const totals = emptyBuckets();
  for (const row of rows) {
    for (const key of Object.keys(totals)) totals[key] += row.buckets?.[key] || 0;
  }
  return totals;
}

export function summarizeTrips(trips = []) {
  const byStatus = {};
  let revenue = 0;
  let vendorCost = 0;
  let profit = 0;
  let munshiyana = 0;
  let localShift = 0;
  let expectedProfit = 0;
  let completedCount = 0;
  let lowMargin = 0;
  for (const t of trips) {
    byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    if (['Booked', 'In Transit', 'Delivered'].includes(t.status) && isLowMarginTrip(t)) lowMargin += 1;
    // Same rule as the app: revenue and profit count completed trips only.
    if (!BILLED_STATUSES.includes(t.status)) { expectedProfit += t.profit || 0; continue; }
    completedCount += 1;
    revenue += t.cFreight || 0;
    vendorCost += t.vFreight || 0;
    profit += t.profit || 0;
    munshiyana += t.munshiyana || 0;
    localShift += t.localShift || 0;
  }
  return {
    tripCount: trips.length,
    revenue,
    vendorCost,
    profit,
    munshiyana,
    localShift,
    netProfit: profit,
    expectedProfit,
    completedCount,
    lowMargin,
    byStatus,
  };
}

export function pnlFromTrips(trips, period) {
  const s = summarizeTrips(trips);
  return {
    period,
    revenue: s.revenue,
    vendorCost: s.vendorCost,
    munshiyana: s.munshiyana,
    localShift: s.localShift,
    netProfit: s.netProfit,
    expectedProfit: s.expectedProfit,
    tripCount: s.completedCount,
  };
}

/**
 * Cash book used by Ask PGT.
 * In: client receipts and expense-register receipts.
 * Out: vendor payments and expense-register payments (payroll is already posted there as Salaries).
 */
export function cashPosition({ expenses = [], payments = [], asOf }) {
  let inflows = 0;
  let outflows = 0;
  let todayIn = 0;
  let todayOut = 0;
  const add = (date, type, amount) => {
    if (!date || date > asOf) return;
    const amt = Number(amount) || 0;
    if (amt === 0) return;
    if (type === 'in') {
      inflows += amt;
      if (date === asOf) todayIn += amt;
    } else {
      outflows += amt;
      if (date === asOf) todayOut += amt;
    }
  };
  for (const e of expenses) add(String(e.date || '').slice(0, 10), e.type === 'in' ? 'in' : 'out', e.amt);
  for (const p of payments) {
    const date = String(p.date || '').slice(0, 10);
    add(date, p.partyType === 'client' ? 'in' : 'out', p.amount);
  }
  return {
    asOf,
    currency: 'PKR',
    inflows,
    outflows,
    position: inflows - outflows,
    todayIn,
    todayOut,
    todayNet: todayIn - todayOut,
  };
}

export function fleetReport(fleet = [], { today, withinDays = 60 } = {}) {
  const counts = {};
  const maintenance = [];
  const insuranceDue = [];
  for (const v of fleet) {
    const status = v.status || 'Available';
    counts[status] = (counts[status] || 0) + 1;
    const until = v.ins ? signedDays(today, String(v.ins).slice(0, 10)) : null;
    if (status === 'Maintenance') {
      maintenance.push({
        reg: untrustedText(v.reg, 40),
        type: untrustedText(v.type, 40),
        status,
        insurance: v.ins ? String(v.ins).slice(0, 10) : null,
        note: untrustedText(v.notes, 80),
      });
    }
    if (until != null && until <= withinDays) {
      insuranceDue.push({
        reg: untrustedText(v.reg, 40),
        status,
        insurance: String(v.ins).slice(0, 10),
        daysUntilExpiry: until,
      });
    }
  }
  return { counts, maintenance, insuranceDue, total: fleet.length };
}

export function fbrReport(invoices = [], countRows = null) {
  const counts = {};
  if (countRows?.length) {
    for (const row of countRows) {
      counts[row.status] = row.count ?? row._count?._all ?? 0;
    }
  } else {
    for (const row of invoices) {
      const status = row.status || 'unknown';
      counts[status] = (counts[status] || 0) + 1;
    }
  }
  const attention = invoices
    .filter(row => ['failed', 'queued', 'uncertain', 'submitting'].includes(row.status))
    .slice(0, 10)
    .map(row => ({
      localNumber: untrustedText(row.localNumber, 40),
      status: row.status,
      error: untrustedText(row.error, 140),
    }));
  return {
    counts,
    failed: counts.failed || 0,
    queued: (counts.queued || 0) + (counts.submitting || 0),
    uncertain: counts.uncertain || 0,
    attention,
  };
}

export function duplicateTrips(candidates = [], universe = candidates) {
  const mapped = universe.map(t => ({
    id: t.id,
    date: t.date,
    client: { name: t.client },
    vehicle: { reg: t.vehicle },
    cFreight: t.cFreight,
  }));
  const flagged = [];
  for (const t of candidates) {
    const result = findTripAnomalies({
      date: t.date,
      clientName: t.client,
      vehicleReg: t.vehicle,
      cFreight: t.cFreight,
      vFreight: t.vFreight,
      profit: t.profit,
    }, mapped, t.id);
    if (result.blockers.length) {
      flagged.push({
        id: t.id,
        date: String(t.date || '').slice(0, 10),
        client: untrustedText(t.client, 80),
        vehicle: untrustedText(t.vehicle, 40),
        detail: result.blockers[0],
      });
    }
  }
  return flagged;
}

export function lowMarginTrips(trips = []) {
  return trips
    .filter(t => ['Booked', 'In Transit', 'Delivered'].includes(t.status) && isLowMarginTrip(t))
    .map(t => ({
      id: t.id,
      date: String(t.date || '').slice(0, 10),
      client: untrustedText(t.client, 80),
      vehicle: untrustedText(t.vehicle, 40),
      revenue: t.cFreight || 0,
      profit: t.profit || 0,
      marginPct: (t.cFreight || 0) > 0 ? Math.round(((t.profit || 0) / t.cFreight) * 1000) / 10 : 0,
    }));
}

export function staffSummary(staff = [], runs = []) {
  const active = staff.filter(s => s.status === 'Active');
  const byDept = {};
  for (const person of active) {
    const dept = person.dept || 'Other';
    if (!byDept[dept]) byDept[dept] = { dept, headcount: 0, salary: 0 };
    byDept[dept].headcount += 1;
    byDept[dept].salary += person.salary || 0;
  }
  const latest = runs[0];
  return {
    headcount: active.length,
    monthlySalary: active.reduce((s, person) => s + (person.salary || 0), 0),
    advancesOutstanding: active.reduce((s, person) => s + (person.advance || 0), 0),
    byDept: Object.values(byDept),
    people: active.slice(0, 20).map(person => ({
      name: untrustedText(person.name, 80),
      position: untrustedText(person.pos, 40),
      dept: untrustedText(person.dept, 40),
      salary: person.salary || 0,
      advance: person.advance || 0,
    })),
    latestPayroll: latest ? {
      month: untrustedText(latest.month, 40),
      date: latest.date,
      gross: latest.gross || 0,
      net: latest.net || 0,
      paid: latest.paid || 0,
      status: latest.status,
    } : null,
  };
}

export function sumBuckets(buckets) {
  return Object.values(buckets || {}).reduce((s, n) => s + (n || 0), 0);
}

export function moneyLine(label, amount) {
  return `${label}: ${pkr(amount)}`;
}
