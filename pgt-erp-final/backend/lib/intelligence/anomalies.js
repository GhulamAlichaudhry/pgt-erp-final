/**
 * Anomaly detection over already-loaded, tenant-scoped ERP data.
 * Pure functions only. Existing shape helpers are reused so the rules match
 * the numbers shown elsewhere in the app.
 */
import { bucketTotals, duplicateTrips, fleetReport, fbrReport, lowMarginTrips, sumBuckets } from '../agent/shape.js';
import { daysBetween } from '../agent/dates.js';
import { untrustedText } from '../agent/text.js';

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };

function item(id, kind, severity, title, detail, amount, screen, extra = {}) {
  return {
    id,
    kind,
    severity,
    title,
    detail: String(detail || ''),
    amount: Math.round(Number(amount) || 0),
    screen,
    ...extra,
  };
}

/**
 * Collect anomalies.
 * @param {object} input
 * @param {Array}  input.trips        recent flat trips
 * @param {Array}  input.agedClients  aged client rows
 * @param {Array}  input.agedVendors  aged vendor rows
 * @param {Array}  input.fleet        fleet rows
 * @param {Array}  input.invoices     FBR attention rows
 * @param {object} input.fbrCounts    FBR status counts
 * @param {object} input.forecast     result of buildForecast
 * @param {string} input.today        YYYY-MM-DD
 */
export function detectAnomalies({
  trips = [],
  agedClients = [],
  agedVendors = [],
  fleet = [],
  invoices = [],
  fbrCounts = null,
  forecast = null,
  today,
  max = 20,
} = {}) {
  const found = [];
  const day = today || forecast?.asOf || '';

  // 1. Possible duplicate trips — same client/vehicle/amount on the same day.
  const duplicates = duplicateTrips(trips);
  for (const row of duplicates.slice(0, 4)) {
    found.push(item(`dup-${row.id}`, 'duplicate', 'high', 'Possible duplicate trip',
      `${row.client} · ${row.vehicle} · ${row.date}. ${row.detail}`, row.amount || 0, 'trips',
      { entityId: String(row.id), date: row.date }));
  }

  // 2. Low-margin active trips — margin leaks before invoicing.
  const low = lowMarginTrips(trips);
  for (const row of low.slice(0, 4)) {
    found.push(item(`margin-${row.id}`, 'margin', 'high', 'Low-margin trip',
      `${row.client} · ${row.vehicle} · ${row.marginPct}% margin on ${row.revenue.toLocaleString()} revenue.`,
      row.profit, 'trips', { entityId: String(row.id), date: row.date }));
  }

  // 3. Receivables that are genuinely overdue beyond their credit terms.
  for (const row of agedClients) {
    const overdue = Number(row.oldestDays) - Number(row.creditDays || 30);
    if (overdue >= 30 && Number(row.balance) > 0) {
      found.push(item(`overdue-client-${row.id}`, 'overdue', overdue >= 90 ? 'high' : 'medium',
        'Client overdue',
        `${row.name} is ${overdue} days past agreed terms, ${untrustedText(String(row.phone || ''), 24)}.`,
        row.balance, 'ledgers', { entityId: String(row.id), date: null }));
    }
  }

  // 4. Concentration risk — one client dominates receivables.
  const totalReceivables = sumBuckets(bucketTotals(agedClients));
  const top = [...agedClients].sort((a, b) => Number(b.balance) - Number(a.balance))[0];
  if (top && totalReceivables > 0 && Number(top.balance) / totalReceivables >= 0.4) {
    const pct = Math.round((Number(top.balance) / totalReceivables) * 100);
    found.push(item('concentration-client', 'concentration', pct >= 60 ? 'high' : 'medium',
      'Receivable concentration',
      `${top.name} accounts for ${pct}% of outstanding receivables.`, top.balance, 'clients',
      { entityId: String(top.id), date: null }));
  }

  // 5. Vendor payables beyond 90 days.
  for (const row of agedVendors) {
    if (Number(row.oldestDays) >= 90 && Number(row.balance) > 0) {
      found.push(item(`overdue-vendor-${row.id}`, 'overdue', 'medium', 'Vendor payable ageing',
        `${row.name} has a balance older than 90 days.`, row.balance, 'ledgers',
        { entityId: String(row.id), date: null }));
    }
  }

  // 6. FBR invoices that need attention.
  const fbr = fbrReport(invoices, fbrCounts);
  if (fbr.failed > 0) {
    found.push(item('fbr-failed', 'fbr', 'high', 'FBR submissions failed',
      `${fbr.failed} invoice${fbr.failed === 1 ? '' : 's'} could not be submitted.`, 0, 'invoices',
      { entityId: null, date: null }));
  }
  if (fbr.uncertain > 0) {
    found.push(item('fbr-uncertain', 'fbr', 'medium', 'FBR status uncertain',
      `${fbr.uncertain} invoice${fbr.uncertain === 1 ? '' : 's'} need verification.`, 0, 'invoices',
      { entityId: null, date: null }));
  }

  // 7. Fleet insurance expiring soon.
  const fleetInfo = fleetReport(fleet, { today: day, withinDays: 30 });
  for (const row of fleetInfo.insuranceDue.slice(0, 4)) {
    found.push(item(`insurance-${row.reg}`, 'insurance', row.daysUntilExpiry <= 7 ? 'high' : 'medium',
      'Insurance expiring',
      `${row.reg} insurance expires in ${row.daysUntilExpiry} day${row.daysUntilExpiry === 1 ? '' : 's'}.`,
      0, 'fleet', { entityId: null, date: row.insurance }));
  }

  // 8. Stale bookings — trips still open long after their date.
  for (const row of trips) {
    if (!['Booked', 'In Transit'].includes(row.status)) continue;
    const age = daysBetween(String(row.date || '').slice(0, 10), day);
    if (age >= 14) {
      found.push(item(`stale-${row.id}`, 'stale', 'low', 'Stale open trip',
        `${row.client || 'Trip'} has been ${row.status.toLowerCase()} for ${age} days.`,
        Number(row.cFreight) || 0, 'trips', { entityId: String(row.id), date: row.date }));
    }
  }

  // 9. Cash-gap warning from the forecast.
  if (forecast?.risk === 'cash_gap') {
    found.push(item('cash-gap', 'cash', 'high', 'Projected cash gap',
      `The 30-day projection ends at ${(forecast.points?.[0]?.cumulative || 0).toLocaleString()} PKR.`,
      Math.abs(forecast.points?.[0]?.cumulative || 0), 'finance', { entityId: null, date: null }));
  }

  found.sort((a, b) =>
    (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9) || b.amount - a.amount);
  return found.slice(0, max);
}

/** Compact counts for dashboard cards. */
export function anomalySummary(items = []) {
  const byKind = {};
  const bySeverity = { high: 0, medium: 0, low: 0 };
  for (const row of items) {
    byKind[row.kind] = (byKind[row.kind] || 0) + 1;
    if (bySeverity[row.severity] != null) bySeverity[row.severity] += 1;
  }
  return { total: items.length, byKind, bySeverity };
}
