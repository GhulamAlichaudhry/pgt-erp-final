import '../server.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildForecast, COLLECTION_PROB, PAYMENT_PROB, bucketFraction, monthlyOpex } from '../lib/intelligence/forecast.js';
import { detectAnomalies, anomalySummary } from '../lib/intelligence/anomalies.js';
import { classify, parseParams, answerQuestion } from '../lib/intelligence/nl.js';

const TODAY = '2026-12-21';

const agedClients = [
  { id: 1, name: 'Al-Falah Traders', balance: 1200000, creditDays: 30, oldestDays: 75, buckets: { '0-30': 200000, '31-60': 300000, '61-90': 500000, '90+': 200000 }, phone: '0300-1' },
  { id: 2, name: 'Pak Grain Mills', balance: 300000, creditDays: 30, oldestDays: 20, buckets: { '0-30': 300000, '31-60': 0, '61-90': 0, '90+': 0 }, phone: '0300-2' },
];
const agedVendors = [
  { id: 1, name: 'Ravi Carriers', balance: 500000, oldestDays: 95, buckets: { '0-30': 0, '31-60': 100000, '61-90': 150000, '90+': 250000 } },
];
const trips = [
  { id: 1, date: '2026-12-20', client: 'Al-Falah Traders', vehicle: 'LTA-4821', cFreight: 300000, vFreight: 220000, profit: 10000, status: 'Delivered' },
  { id: 2, date: '2026-12-18', client: 'Pak Grain Mills', vehicle: 'KHI-9930', cFreight: 250000, vFreight: 180000, profit: 40000, status: 'In Transit' },
  { id: 3, date: '2026-11-20', client: 'Al-Falah Traders', vehicle: 'LTA-4821', cFreight: 300000, vFreight: 220000, profit: 45000, status: 'Booked' },
  { id: 4, date: '2026-12-20', client: 'Al-Falah Traders', vehicle: 'LTA-4821', cFreight: 300000, vFreight: 220000, profit: 45000, status: 'Delivered' },
];
const expenses = [
  { date: '2026-12-15', amt: 90000, type: 'out' },
  { date: '2026-11-15', amt: 80000, type: 'out' },
  { date: '2026-10-15', amt: 70000, type: 'out' },
  { date: '2026-12-10', amt: 20000, type: 'in' },
];

test('forecast: bucket fractions are bounded and monotonic in the horizon', () => {
  assert.equal(bucketFraction('0-30', 30), 1);
  assert.equal(bucketFraction('0-30', 0), 0);
  assert.equal(bucketFraction('0-30', 90), 1);
  assert.ok(bucketFraction('90+', 30) < bucketFraction('90+', 90));
  assert.equal(bucketFraction('nonsense', 30), 0);
  assert.ok(COLLECTION_PROB['90+'] < COLLECTION_PROB['0-30']);
  assert.ok(PAYMENT_PROB['0-30'] > COLLECTION_PROB['0-30']);
});

test('forecast: average monthly opex excludes inflows and old rows', () => {
  assert.equal(monthlyOpex(expenses, TODAY), 80000);
  assert.equal(monthlyOpex([], TODAY), 0);
});

test('forecast: projects three windows with rising inflows and explicit assumptions', () => {
  const f = buildForecast({ agedClients, agedVendors, expenses, today: TODAY, openingCash: 200000 });
  assert.deepEqual(f.points.map(p => p.day), [30, 60, 90]);
  assert.ok(f.points[0].inflow > 0);
  assert.ok(f.points[2].inflow >= f.points[0].inflow);
  assert.ok(f.points[2].outflow > f.points[0].outflow);
  assert.equal(f.points[0].cumulative, Math.round(200000 + f.points[0].net));
  assert.equal(f.exposure.receivables, 1500000);
  assert.equal(f.exposure.payables, 500000);
  assert.equal(f.exposure.monthlyOpex, 80000);
  assert.ok(f.assumptions.length >= 3);
  assert.ok(['cash_gap', 'tight', 'healthy'].includes(f.risk));
});

test('anomalies: detects duplicates, low margin, overdue and concentration', () => {
  const forecast = buildForecast({ agedClients, agedVendors, expenses, today: TODAY, openingCash: 0 });
  const rows = detectAnomalies({
    trips, agedClients, agedVendors, fleet: [
      { reg: 'PSH-3388', status: 'Available', ins: '2026-12-28' },
    ],
    fbrCounts: [{ status: 'submitted', count: 8 }, { status: 'failed', count: 2 }],
    invoices: [], forecast, today: TODAY,
  });
  const kinds = new Set(rows.map(r => r.kind));
  assert.ok(kinds.has('duplicate'), 'duplicate trip detected');
  assert.ok(kinds.has('margin'), 'low-margin trip detected');
  assert.ok(kinds.has('overdue'), 'overdue client detected');
  assert.ok(kinds.has('concentration'), 'concentration detected');
  assert.ok(kinds.has('fbr'), 'FBR failures detected');
  assert.ok(kinds.has('insurance'), 'insurance expiry detected');
  assert.ok(rows.every(r => r.id && r.severity && r.title));
  assert.deepEqual(anomalySummary(rows).bySeverity.high > 0, true);
});

test('anomalies: empty data yields no signals', () => {
  const rows = detectAnomalies({ today: TODAY });
  assert.deepEqual(rows, []);
  assert.deepEqual(anomalySummary(rows), { total: 0, byKind: {}, bySeverity: { high: 0, medium: 0, low: 0 } });
});

test('nl: classifies intents and parses periods', () => {
  assert.equal(classify('show me the 30 day cash forecast'), 'forecast');
  assert.equal(classify('cash position today'), 'cash');
  assert.equal(classify('which clients owe the most'), 'receivables');
  assert.equal(classify('profit and loss last month'), 'pnl');
  assert.equal(classify('gaadi insurance expiry'), 'fleet');
  assert.equal(classify('something completely unrelated'), 'unknown');
  const last = parseParams('profit last month', TODAY);
  assert.equal(last.period.key, '2026-11');
  const top3 = parseParams('top 3 clients', TODAY);
  assert.equal(top3.limit, 3);
  const explicit = parseParams('revenue 2026-10', TODAY);
  assert.equal(explicit.period.key, '2026-10');
});

test('nl: answers are grounded, role-gated and carry tables/links', () => {
  const forecast = buildForecast({ agedClients, agedVendors, expenses, today: TODAY, openingCash: 200000 });
  const anomalies = detectAnomalies({ trips, agedClients, agedVendors, today: TODAY, forecast });
  const snapshot = { trips, fleet: [], fbrCounts: [{ status: 'submitted', count: 8 }, { status: 'failed', count: 2 }] };
  const base = { snapshot, agedClients, agedVendors, forecast, anomalies, cash: {
    asOf: TODAY, inflows: 500000, outflows: 300000, position: 200000, todayIn: 0, todayOut: 0, todayNet: 0,
  }, today: TODAY };

  const cash = answerQuestion({ ...base, question: 'what is our cash position today?', role: 'Super Admin' });
  assert.match(cash.answer, /Rs 200,000/);
  assert.equal(cash.intent, 'cash');
  assert.ok(cash.links.length);

  const rec = answerQuestion({ ...base, question: 'top 2 clients who owe the most', role: 'Manager Finance' });
  assert.equal(rec.intent, 'receivables');
  assert.equal(rec.table.rows.length, 2);
  assert.match(rec.answer, /Al-Falah Traders/);

  const fc = answerQuestion({ ...base, question: 'show the 30 day cash forecast', role: 'Report Viewer' });
  assert.equal(fc.intent, 'forecast');
  assert.ok(fc.chart);

  const denied = answerQuestion({ ...base, question: 'what is our cash position today?', role: 'Data Entry' });
  assert.equal(denied.denied, true);
  assert.doesNotMatch(denied.answer, /Rs/);

  const unknown = answerQuestion({ ...base, question: 'tell me a joke', role: 'Operations' });
  assert.equal(unknown.intent, 'unknown');
  assert.ok(unknown.followUps.length >= 2);
});
