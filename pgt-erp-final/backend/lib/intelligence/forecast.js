/**
 * Cash-flow forecasting from live aged balances.
 *
 * Pure functions: no I/O, no clock, no LLM. The caller supplies "today" and
 * already tenant-scoped data. Probabilities are explicit assumptions and are
 * returned with the result so the UI can show them rather than hiding them.
 */

export const HORIZONS = [30, 60, 90];

/** Share of an aged balance expected to settle within its window. */
export const COLLECTION_PROB = { '0-30': 0.90, '31-60': 0.65, '61-90': 0.40, '90+': 0.15 };
export const PAYMENT_PROB = { '0-30': 0.95, '31-60': 0.80, '61-90': 0.55, '90+': 0.30 };

const BUCKET_LOWER = { '0-30': 0, '31-60': 30, '61-90': 60, '90+': 90 };
const BUCKETS = Object.keys(COLLECTION_PROB);

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

/** Fraction of a bucket expected to move within `days`, 0..1. */
export function bucketFraction(bucket, days) {
  if (!BUCKETS.includes(bucket)) return 0;
  if (bucket === '90+') return clamp(days / 90, 0, 1) * 0.5;
  return clamp((Number(days) - BUCKET_LOWER[bucket]) / 30, 0, 1);
}

function totalBuckets(rows) {
  const totals = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
  for (const row of rows || []) {
    for (const key of BUCKETS) totals[key] += Number(row?.buckets?.[key]) || 0;
  }
  return totals;
}

/** Average monthly non-salary cash outflow from the expense register. */
export function monthlyOpex(expenses = [], today, lookbackDays = 90) {
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - lookbackDays);
  const fromKey = from.toISOString().slice(0, 10);
  let total = 0;
  let months = 0;
  const byMonth = {};
  for (const row of expenses || []) {
    const date = String(row?.date || '').slice(0, 10);
    if (!date || date < fromKey || date > today || row?.type === 'in') continue;
    const amt = Math.max(0, Number(row?.amt) || 0);
    const key = date.slice(0, 7);
    byMonth[key] = (byMonth[key] || 0) + amt;
  }
  for (const value of Object.values(byMonth)) { total += value; months += 1; }
  return months ? Math.round(total / months) : 0;
}

/**
 * Build a 30/60/90-day cash projection.
 * @param {object} input
 * @param {Array}  input.agedClients client rows with `buckets`
 * @param {Array}  input.agedVendors vendor rows with `buckets`
 * @param {Array}  input.expenses    expense register rows
 * @param {string} input.today       YYYY-MM-DD
 * @param {number} input.openingCash current cash position
 */
export function buildForecast({
  agedClients = [],
  agedVendors = [],
  expenses = [],
  today,
  openingCash = 0,
} = {}) {
  const inflowBuckets = totalBuckets(agedClients);
  const outflowBuckets = totalBuckets(agedVendors);
  const opex = monthlyOpex(expenses, today);
  const opening = Number(openingCash) || 0;

  const points = HORIZONS.map(days => {
    let inflow = 0;
    let outflow = 0;
    for (const key of BUCKETS) {
      inflow += inflowBuckets[key] * COLLECTION_PROB[key] * bucketFraction(key, days);
      outflow += outflowBuckets[key] * PAYMENT_PROB[key] * bucketFraction(key, days);
    }
    outflow += opex * (days / 30);
    const net = Math.round(inflow - outflow);
    return {
      day: days,
      label: `${days} days`,
      inflow: Math.round(inflow),
      outflow: Math.round(outflow),
      net,
      cumulative: Math.round(opening + net),
      opex: Math.round(opex * (days / 30)),
    };
  });

  const worst = points[0]?.cumulative ?? opening;
  return {
    asOf: today,
    currency: 'PKR',
    openingCash: Math.round(opening),
    points,
    exposure: {
      receivables: Math.round(Object.values(inflowBuckets).reduce((a, b) => a + b, 0)),
      payables: Math.round(Object.values(outflowBuckets).reduce((a, b) => a + b, 0)),
      monthlyOpex: opex,
    },
    risk: worst < 0 ? 'cash_gap' : worst < opening * 0.25 ? 'tight' : 'healthy',
    assumptions: [
      'Receivables are bucketed by age; older balances are assigned a lower chance of collection.',
      'Payables use a higher settlement probability than receivables because vendor terms are shorter.',
      'Recurring operating expenses are the average monthly outflow in the last 90 days.',
      'This is a planning estimate, not a promise of payment; undated balances are excluded.',
    ],
  };
}
