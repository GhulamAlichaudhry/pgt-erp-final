/**
 * Deterministic natural-language analytics engine.
 *
 * Works without an external LLM key. Questions are classified into a small set
 * of intents, answered only from the supplied snapshot, and always returned
 * with the numbers and the screen they came from. No invented figures.
 */
import { bucketTotals, summarizeTrips, sumBuckets } from '../agent/shape.js';
import { addDays, monthRange, shiftMonth, todayIn } from '../agent/dates.js';
import { pkr, untrustedText } from '../agent/text.js';
import { roleSatisfies } from '../agent/permissions.js';

export const INTENTS = [
  'forecast', 'cash', 'receivables', 'payables', 'pnl', 'trips',
  'low_margin', 'anomalies', 'fleet', 'fbr', 'summary', 'unknown',
];

/** Intent → minimum role gate. Mirrors the existing Ask PGT tool permissions. */
const GATE = {
  forecast: 'financial', cash: 'financial', receivables: 'financial', payables: 'financial',
  pnl: 'financial', trips: 'authenticated', low_margin: 'financial', anomalies: 'authenticated',
  fleet: 'authenticated', fbr: 'financial', summary: 'financial', unknown: 'authenticated',
};

const RULES = [
  { intent: 'forecast', words: ['forecast', 'projection', 'project', 'next 30', 'next 60', 'next 90', 'coming month', 'future cash', 'cash next', 'agla', 'aane wala'] },
  { intent: 'fbr', words: ['fbr', 'digital invoice', 'einvoice', 'e-invoice', 'tax invoice', 'submission'] },
  { intent: 'low_margin', words: ['low margin', 'margin leak', 'loss making', 'low profit', 'weak margin', 'kam margin', 'kam munafa'] },
  { intent: 'anomalies', words: ['anomal', 'duplicate', 'alert', 'risk', 'problem', 'issue', 'attention', 'masla', 'galti'] },
  { intent: 'receivables', words: ['receivable', 'owes', 'owe', 'outstanding', 'client balance', 'udhaar', 'wajib', ' unpaid', 'top client', 'debt'] },
  { intent: 'payables', words: ['payable', 'we owe', 'vendor balance', 'broker balance', 'supplier', 'vendor due'] },
  { intent: 'cash', words: ['cash', 'liquidity', 'bank balance', 'funds', 'nakd', 'cash position'] },
  { intent: 'fleet', words: ['fleet', 'vehicle', 'truck', 'insurance', 'maintenance', 'gaadi'] },
  { intent: 'pnl', words: ['profit', 'revenue', 'p&l', 'pnl', 'income', 'munafa', 'kamai', 'margin'] },
  { intent: 'trips', words: ['trip', 'booking', 'delivery', 'builty', 'how many', 'safar'] },
  { intent: 'summary', words: ['summary', 'overview', 'brief', 'overall', 'today', 'status', 'khulasa'] },
];

export function classify(question) {
  const text = String(question || '').toLowerCase().replace(/[^\p{L}\p{N}\s&+'-]/gu, ' ');
  for (const rule of RULES) {
    if (rule.words.some(word => text.includes(word))) return rule.intent;
  }
  return 'unknown';
}

/** Extract period and limit from free text. Defaults follow the existing agent rules. */
export function parseParams(question, today = todayIn()) {
  const text = String(question || '').toLowerCase();
  const day = today || todayIn();
  let period = { kind: 'month', key: day.slice(0, 7), from: `${day.slice(0, 7)}-01`, to: day };
  if (/last month|pichhle? mahine|previous month/.test(text)) {
    const key = shiftMonth(day.slice(0, 7), -1);
    period = { kind: 'month', key, ...monthRange(key) };
  } else if (/this month|is mahine|current month/.test(text)) {
    period = { kind: 'month', key: day.slice(0, 7), ...monthRange(day.slice(0, 7)), to: day };
  } else if (/today|aaj/.test(text)) {
    period = { kind: 'day', key: day, from: day, to: day };
  } else if (/last 7 days|past week|hafte/.test(text)) {
    period = { kind: 'range', key: `7d`, from: addDays(day, -6), to: day };
  } else if (/last 30 days|past month/.test(text)) {
    period = { kind: 'range', key: '30d', from: addDays(day, -29), to: day };
  }
  const monthMatch = String(question || '').match(/\b(20\d{2})-(\d{2})\b/);
  if (monthMatch) {
    period = { kind: 'month', key: monthMatch[0], ...monthRange(monthMatch[0]) };
  }
  const limitMatch = String(question || '').match(/\b(top|first)\s+(\d{1,2})\b/i);
  const limit = limitMatch ? Math.min(15, Math.max(1, Number(limitMatch[2]))) : 5;
  return { period, limit };
}

function periodLabel(period) {
  if (period.kind === 'day') return period.key;
  if (period.kind === 'range') return `${period.from} to ${period.to}`;
  return period.key;
}

function answer(answerText, extra = {}) {
  return { answer: String(answerText || '').trim(), intent: 'unknown', period: null, table: null, chart: null, links: [], followUps: [], ...extra };
}

function denied(gate, role) {
  return answer(`This login cannot see that report. Ask your administrator for ${gate} access.`, { denied: true });
}

function inPeriod(trip, period) {
  const date = String(trip?.date || '').slice(0, 10);
  return Boolean(date) && date >= period.from && date <= period.to;
}

function tableOf(title, columns, rows) {
  return { title, columns, rows };
}

/**
 * Answer a question from a snapshot.
 * @param {object} input
 * @param {string} input.question
 * @param {string} input.role
 * @param {object} input.snapshot { trips, ledgerTrips, clients, vendors, expenses, payments, fleet, ... }
 * @param {Array}  input.agedClients
 * @param {Array}  input.agedVendors
 * @param {object} input.cash
 * @param {object} input.forecast
 * @param {Array}  input.anomalies
 * @param {string} input.today
 */
export function answerQuestion({
  question = '', role, snapshot = {}, agedClients = [], agedVendors = [],
  cash = null, forecast = null, anomalies = [], today = todayIn(),
} = {}) {
  const intent = classify(question);
  const { period, limit } = parseParams(question, today);
  if (!roleSatisfies(role, GATE[intent] || 'authenticated')) return denied(GATE[intent], role);

  const trips = snapshot.trips || [];
  const periodTrips = trips.filter(t => inPeriod(t, period));
  const stats = summarizeTrips(periodTrips);
  const followUps = [];
  let out;

  switch (intent) {
    case 'forecast': {
      if (!forecast) return answer('No forecast is available for this tenant yet.', { intent });
      const p30 = forecast.points[0];
      const p90 = forecast.points[2];
      out = answer(
        `30-day projection: ${pkr(p30.inflow)} expected in, ${pkr(p30.outflow)} expected out, net ${pkr(p30.net)}. ` +
        `Opening cash ${pkr(forecast.openingCash)} gives a 30-day close of ${pkr(p30.cumulative)}. ` +
        `By 90 days the projection is ${pkr(p90.cumulative)}. Assumptions: ${forecast.assumptions[0]}`,
        {
          intent, period: forecast.asOf,
          chart: { type: 'bars', rows: forecast.points.map(p => ({ key: p.label, rev: p.inflow, cost: p.outflow, prof: p.net })) },
          table: tableOf('Cash-flow projection', ['Window', 'Inflow', 'Outflow', 'Net', 'Closing cash'],
            forecast.points.map(p => [p.label, pkr(p.inflow), pkr(p.outflow), pkr(p.net), pkr(p.cumulative)])),
          links: [{ page: 'finance', label: 'Cash flow' }],
        });
      followUps.push('What is our cash position today?', 'Which clients owe the most?');
      break;
    }
    case 'cash': {
      if (!cash) return answer('No cash register data is available yet.', { intent });
      out = answer(
        `As of ${cash.asOf}, recorded inflows are ${pkr(cash.inflows)} and outflows ${pkr(cash.outflows)}, ` +
        `a net cash position of ${pkr(cash.position)}. Today's movement is ${pkr(cash.todayNet)}. ` +
        `Payroll appears only as the Salaries expense already posted.`,
        { intent, period: cash.asOf, links: [{ page: 'finance', label: 'Cash flow' }] });
      followUps.push('Show the 30-day cash forecast');
      break;
    }
    case 'receivables': {
      const ranked = [...agedClients].sort((a, b) => b.balance - a.balance).slice(0, limit);
      const total = sumBuckets(bucketTotals(agedClients));
      if (!ranked.length) return answer('No outstanding client balances were found.', { intent });
      out = answer(
        `Outstanding receivables total ${pkr(total)} across ${agedClients.length} client${agedClients.length === 1 ? '' : 's'}. ` +
        `The largest: ${ranked.map((r, i) => `${i + 1}. ${untrustedText(r.name, 40)} ${pkr(r.balance)}`).join('; ')}.`,
        {
          intent, period: today,
          table: tableOf('Largest receivables', ['Client', 'Balance', 'Oldest', '0-30', '31-60', '61-90', '90+'],
            ranked.map(r => [untrustedText(r.name, 40), pkr(r.balance), r.oldestDays == null ? 'undated' : `${r.oldestDays}d`,
              pkr(r.buckets['0-30']), pkr(r.buckets['31-60']), pkr(r.buckets['61-90']), pkr(r.buckets['90+'])])),
          links: [{ page: 'ledgers', label: 'Ledgers' }],
        });
      followUps.push('Show the cash-flow forecast', 'Which clients are overdue?');
      break;
    }
    case 'payables': {
      const ranked = [...agedVendors].sort((a, b) => b.balance - a.balance).slice(0, limit);
      const total = sumBuckets(bucketTotals(agedVendors));
      if (!ranked.length) return answer('No outstanding vendor balances were found.', { intent });
      out = answer(
        `Outstanding payables total ${pkr(total)}. The largest: ${ranked.map((r, i) => `${i + 1}. ${untrustedText(r.name, 40)} ${pkr(r.balance)}`).join('; ')}.`,
        {
          intent, period: today,
          table: tableOf('Largest payables', ['Vendor', 'Balance', 'Oldest', '90+'],
            ranked.map(r => [untrustedText(r.name, 40), pkr(r.balance), r.oldestDays == null ? 'undated' : `${r.oldestDays}d`, pkr(r.buckets['90+'])])),
          links: [{ page: 'ledgers', label: 'Ledgers' }],
        });
      followUps.push('Show the 30-day cash forecast');
      break;
    }
    case 'pnl': {
      out = answer(
        `For ${periodLabel(period)}: revenue ${pkr(stats.revenue)}, vendor cost ${pkr(stats.vendorCost)}, ` +
        `munshiyana ${pkr(stats.munshiyana)}, local shift ${pkr(stats.localShift)}, net profit ${pkr(stats.netProfit)} ` +
        `across ${stats.tripCount} trip${stats.tripCount === 1 ? '' : 's'}.`,
        {
          intent, period,
          chart: { type: 'bars', rows: [{ key: periodLabel(period), rev: stats.revenue, cost: stats.vendorCost, prof: stats.netProfit }] },
          table: tableOf('Profit and loss', ['Metric', 'Amount'], [
            ['Revenue', pkr(stats.revenue)], ['Vendor cost', pkr(stats.vendorCost)],
            ['Munshiyana', pkr(stats.munshiyana)], ['Local shift', pkr(stats.localShift)], ['Net profit', pkr(stats.netProfit)],
          ]),
          links: [{ page: 'reports', label: 'Reports' }],
        });
      followUps.push('How many trips this month?', 'Which trips have low margin?');
      break;
    }
    case 'trips': {
      out = answer(
        `${periodLabel(period)}: ${stats.tripCount} trip${stats.tripCount === 1 ? '' : 's'} recorded, ` +
        `revenue ${pkr(stats.revenue)} and profit ${pkr(stats.profit)}. ` +
        `By status: ${Object.entries(stats.byStatus).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}.`,
        { intent, period, table: tableOf('Trip status', ['Status', 'Count'], Object.entries(stats.byStatus)), links: [{ page: 'trips', label: 'Log book' }] });
      followUps.push('Show profit and loss', 'Which trips have low margin?');
      break;
    }
    case 'low_margin': {
      const low = (snapshot.trips || []).filter(t => ['Booked', 'In Transit', 'Delivered'].includes(t.status))
        .map(t => ({ ...t, pct: t.cFreight > 0 ? (t.profit / t.cFreight) * 100 : 0 }))
        .filter(t => t.pct < 8).sort((a, b) => a.pct - b.pct).slice(0, limit);
      if (!low.length) return answer('No active trips below the 8% margin threshold were found.', { intent });
      out = answer(
        `${low.length} active trip${low.length === 1 ? '' : 's'} below 8% margin: ` +
        `${low.map(t => `${untrustedText(t.client || t.builty || 'Trip', 30)} ${t.pct.toFixed(1)}%`).join('; ')}.`,
        {
          intent, period: today,
          table: tableOf('Low-margin trips', ['Trip', 'Client', 'Revenue', 'Profit', 'Margin %'],
            low.map(t => [t.id, untrustedText(t.client || '', 40), pkr(t.cFreight), pkr(t.profit), `${t.pct.toFixed(1)}%`])),
          links: [{ page: 'trips', label: 'Log book' }],
        });
      followUps.push('Show all anomalies', 'What is our profit this month?');
      break;
    }
    case 'anomalies': {
      if (!anomalies.length) return answer('No anomalies were detected in the current data.', { intent });
      const high = anomalies.filter(a => a.severity === 'high');
      out = answer(
        `${anomalies.length} signal${anomalies.length === 1 ? '' : 's'} detected, ${high.length} high severity. ` +
        `${anomalies.slice(0, 4).map(a => `${a.title}: ${a.detail}`).join(' ')}`,
        {
          intent, period: today,
          table: tableOf('Detected anomalies', ['Severity', 'Type', 'Detail', 'Amount'],
            anomalies.slice(0, 10).map(a => [a.severity, a.kind, untrustedText(a.detail, 90), a.amount ? pkr(a.amount) : '—'])),
          links: [{ page: 'intelligence', label: 'Intelligence' }],
        });
      followUps.push('Which clients owe the most?', 'Show the 30-day cash forecast');
      break;
    }
    case 'fleet': {
      const rows = snapshot.fleet || [];
      const counts = {};
      for (const v of rows) counts[v.status || 'Available'] = (counts[v.status || 'Available'] || 0) + 1;
      out = answer(
        `Fleet: ${rows.length} vehicle${rows.length === 1 ? '' : 's'}. ` +
        `${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ') || 'No records'}.`,
        { intent, period: today, table: tableOf('Fleet by status', ['Status', 'Count'], Object.entries(counts)), links: [{ page: 'fleet', label: 'Fleet' }] });
      followUps.push('Show current anomalies');
      break;
    }
    case 'fbr': {
      const counts = snapshot.fbrCounts || {};
      const failed = Number(counts.failed) || 0;
      const queued = (Number(counts.queued) || 0) + (Number(counts.submitting) || 0);
      out = answer(
        `FBR invoices: ${JSON.stringify(counts)}. Failed: ${failed}. Queued or submitting: ${queued}.`,
        { intent, period: today, table: tableOf('FBR status', ['Status', 'Count'], Object.entries(counts)), links: [{ page: 'invoices', label: 'Invoices' }] });
      followUps.push('Show current anomalies');
      break;
    }
    case 'summary': {
      out = answer(
        `Today ${today}: ${stats.tripCount} trips in ${periodLabel(period)}, revenue ${pkr(stats.revenue)}, ` +
        `profit ${pkr(stats.profit)}. Receivables ${pkr(sumBuckets(bucketTotals(agedClients)))}, ` +
        `payables ${pkr(sumBuckets(bucketTotals(agedVendors)))}. ` +
        `${anomalies.length} anomaly signal${anomalies.length === 1 ? '' : 's'} need attention.`,
        { intent, period, links: [{ page: 'intelligence', label: 'Intelligence' }] });
      followUps.push('Show the 30-day cash forecast', 'Which clients owe the most?');
      break;
    }
    default: {
      out = answer(
        'I can answer questions about cash flow, the 30/60/90-day forecast, revenue and profit, trips, ' +
        'receivables, payables, fleet, FBR invoices and detected anomalies. Try one of those.',
        { intent: 'unknown' });
      followUps.push('What is our cash position today?', 'Show the 30-day cash forecast', 'Which clients owe the most?');
    }
  }

  out.followUps = followUps.slice(0, 3);
  out.confidence = 'grounded';
  return out;
}
