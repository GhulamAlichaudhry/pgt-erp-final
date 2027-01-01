import test from 'node:test';
import assert from 'node:assert/strict';
import { computeClientBalance, computeVendorBalance } from '../lib/balances.js';
import { computeGstInvoice as serverTax, tripWhtRate as serverRate, whtRateOn as serverRateOn } from '../lib/tax.js';
import { computeGstInvoice, tripWhtRate, whtLabel, whtRateOn } from '../../frontend/src/lib/tax.js';
import { amountParts, buildClientLedger, buildVendorLedger, ledgerForPeriod, partyLedgers, periodName, periodRange, receivablesAging } from '../../frontend/src/lib/statement.js';
import { withRunningBalance } from '../../frontend/src/lib/payrollCash.js';
import { cashOutflowParts } from '../../frontend/src/lib/dashboardCash.js';
import { companyProfit } from '../../frontend/src/lib/companyProfit.js';
import { INSTALLMENT_HEAD } from '../../frontend/src/lib/installments.js';

test('dashboard cash-outflow split preserves the old total and does not change company profit', () => {
  const entries = [
    { date:'2026-12-05', cat:'Office Rent', type:'out', amt:50000 },
    { date:'2026-12-06', cat:INSTALLMENT_HEAD, type:'out', amt:70000 },
    { date:'2026-12-08', cat:INSTALLMENT_HEAD, type:'in', amt:10000 },
    { date:'2026-12-10', cat:'Staff Advances', type:'out', amt:20000 },
  ];
  assert.deepEqual(cashOutflowParts(entries), { exp:140000, assetExp:70000, otherExp:70000 });
  assert.deepEqual(cashOutflowParts([]), { exp:0, assetExp:0, otherExp:0 });
  const p=companyProfit({tripProfit:300000,expenses:entries});
  assert.equal(p.loans,60000); // P&L uses net payments; cash outflow remains gross.
  assert.equal(p.net,190000);
  assert.equal(p.net+p.loans,250000);
});

const MONTHS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
let seed = 7;
const rnd = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pick = list => list[rnd(list.length)];
const day = () => `${pick(MONTHS)}-${String(1 + rnd(28)).padStart(2, '0')}`;

const clients = ['Alpha', 'Beta & Sons', 'Gamma, Lahore'].map((name, i) => ({ id: i + 1, name, ob: [50000, 0, -12000][i], creditDays: [30, 45, 0][i], _payments: [] }));
const vendors = ['Haji Goods', 'Ittehad'].map((name, i) => ({ id: i + 1, name, ob: [0, 25000][i], _payments: [] }));
const trips = Array.from({ length: 400 }, (_, i) => {
  const t = {
    id: i + 1, date: day(), client: pick(clients).name, broker: pick(vendors).name, vehicle: 'LES-1', product: 'Feed', route: 'SWL to KHI',
    status: pick(['Booked', 'In Transit', 'Delivered', 'Invoiced', 'Paid']), builty: String(1000 + i),
    cFreight: 40000 + rnd(90000), vFreight: 30000 + rnd(80000), clientHalting: pick([0, 0, 4000]), vendorHalting: pick([0, 0, 3000]),
    weightStationCharges: pick([0, 0, 900]), vendorWeightStation: pick([0, 0, 700]), munshiyana: pick([0, 500, 1000]),
    isGSTInvoice: rnd(3) === 0, gstPct: pick(['15', '16']), gstDeduct20: rnd(2) === 0,
  };
  return { ...t, ...computeGstInvoice({ ...t, whtPct: pick([6, 7]) }) };
});
for (let i = 0; i < 90; i++) {
  const client = rnd(2) === 0, party = pick(client ? clients : vendors);
  party._payments.push({ id: i + 1, [client ? 'clientId' : 'vendorId']: party.id, date: day(), amount: 20000 + rnd(400000), method: 'Online Transfer', bank: 'Faysal Bank', ref: 'x' });
}
const both = [['client', clients, computeClientBalance], ['vendor', vendors, computeVendorBalance]];

test('a ledger for all time closes on the balance the app keeps', () => {
  for (const [type, parties, balance] of both) {
    for (const l of partyLedgers(type, parties, trips)) assert.equal(l.closing, balance(l.party, trips, l.party._payments), l.party.name);
  }
});

test('a month shows only its own trips and payments, and nothing is lost between months', () => {
  for (const [type, parties] of both) {
    const whole = partyLedgers(type, parties, trips);
    let last = whole.map(l => l.opening);
    const seen = whole.map(() => 0);
    for (const mo of MONTHS) {
      partyLedgers(type, parties, trips, periodRange({ mo })).forEach((l, i) => {
        assert.ok(l.rows.every(e => e.date.startsWith(mo)));
        assert.equal(l.opening, last[i], `${l.party.name} ${mo} starts where the month before ended`);
        assert.equal(l.closing, l.opening + l.debit - l.credit);
        assert.equal(l.trips + l.payments, l.rows.length);
        last[i] = l.closing;
        seen[i] += l.rows.length;
      });
    }
    whole.forEach((l, i) => { assert.equal(last[i], l.closing); assert.equal(seen[i], l.rows.length); });
  }
});

test('one vendor for November: opening balance, then November only', () => {
  const vendor = { id: 9, name: 'V', ob: 1000, _payments: [{ id: 1, vendorId: 9, date: '2026-10-20', amount: 40000 }, { id: 2, vendorId: 9, date: '2026-11-15', amount: 30000 }, { id: 3, vendorId: 9, date: '2026-12-02', amount: 5000 }] };
  const trip = (id, date, status = 'Delivered') => ({ id, date, status, broker: 'V', vFreight: 60000, vendorHalting: 2000, munshiyana: 500 });
  const [l] = partyLedgers('vendor', [vendor], [trip(1, '2026-10-05'), trip(2, '2026-11-01'), trip(3, '2026-11-30'), trip(4, '2026-11-12', 'In Transit'), trip(5, '2026-12-01')], periodRange({ mo: '2026-11' }));
  assert.equal(l.opening, 1000 + 61500 - 40000);
  assert.deepEqual(l.rows.map(e => [e.date, e.debit, e.credit]), [['2026-11-01', 61500, 0], ['2026-11-15', 0, 30000], ['2026-11-30', 61500, 0]]);
  assert.equal(l.closing, 22500 + 123000 - 30000);
  assert.equal(l.rows.at(-1).balance, l.closing);
});

test('an entry with no date counts in the opening balance and is not dropped', () => {
  const l = ledgerForPeriod([{ id: 'ob-1', date: '', debit: 100, credit: 0 }, { id: 'p-1', date: '', debit: 0, credit: 30 }, { id: 't-1', date: '2026-11-02', debit: 50, credit: 0 }], { from: '', to: '' });
  assert.equal(l.opening, 70);
  assert.equal(l.closing, 120);
});

test('the parts of a trip add up to its ledger amount', () => {
  const rows = [...clients.flatMap(c => buildClientLedger(c, trips, c._payments)), ...vendors.flatMap(v => buildVendorLedger(v, trips, v._payments))].filter(e => e.id.startsWith('t-'));
  assert.ok(rows.some(e => e.isGST) && rows.length > 300);
  for (const e of rows) {
    const parts = amountParts(e);
    assert.equal(parts.reduce((s, [, v]) => s + v, 0), e.debit);
    assert.ok(!parts.some(([l]) => l === 'Other'), 'every part has its own name');
  }
});

test('withholding tax: 7% from 1 July 2026, 6% before, or the rate that was chosen', () => {
  for (const on of [whtRateOn, serverRateOn]) {
    assert.equal(on('2026-06-30'), 6);
    assert.equal(on('2026-07-01'), 7);
    assert.equal(on(''), 7);
  }
  const base = { cFreight: 100000, clientHalting: 5000, gstPct: '16', isGSTInvoice: true, gstDeduct20: true };
  assert.deepEqual(computeGstInvoice({ ...base, whtPct: 7 }), { gstAmount: 16800, gstDeduction: 3360, incomeTax: 8526, totalInvoice: 121800, invoiceTotal: 109914 });
  assert.equal(computeGstInvoice({ ...base, whtPct: 6 }).incomeTax, 7308);
  assert.equal(computeGstInvoice({ ...base, whtPct: 99 }).incomeTax, 7308, 'an unknown rate is not used');
  for (const whtPct of [6, 7]) assert.deepEqual(serverTax({ ...base, whtPct }), computeGstInvoice({ ...base, whtPct }));
});

test('an old trip keeps the rate it was saved with', () => {
  for (let i = 0; i < 500; i++) {
    const whtPct = pick([6, 7]);
    const t = { date: day(), cFreight: 5000 + rnd(900000), clientHalting: rnd(20000), gstPct: pick(['15', '16']), isGSTInvoice: true, gstDeduct20: rnd(2) === 0 };
    const saved = { ...t, ...computeGstInvoice({ ...t, whtPct }) };
    assert.equal(tripWhtRate(saved), whtPct);
    assert.equal(serverRate(saved), whtPct);
  }
  assert.equal(whtLabel([{ isGSTInvoice: true, date: '2026-05-01' }, { isGSTInvoice: true, date: '2026-08-01' }, { isGSTInvoice: false, date: '2026-08-01' }]), '6% / 7%');
});

test('ageing: late amounts add up to the balance and belong to the newest bills', () => {
  const c = { id: 1, name: 'C', ob: 10000, creditDays: 30, _payments: [{ id: 1, clientId: 1, date: '2026-10-01', amount: 60000 }] };
  const trip = (id, date) => ({ id, date, client: 'C', status: 'Delivered', cFreight: 50000 });
  const list = [trip(1, '2026-07-01'), trip(2, '2026-09-20'), trip(3, '2026-11-25')];
  // Billed 150,000 + 10,000 opening − 60,000 paid: the opening balance and the July bill are settled.
  const [a] = receivablesAging([c], list, '2026-11-30');
  assert.deepEqual([a.total, a.due, a.d30, a.d60, a.over, a.oldest, a.late], [100000, 50000, 0, 50000, 0, '2026-09-20', 41]);
  // On an earlier date the later bill does not exist yet.
  assert.equal(receivablesAging([c], list, '2026-10-05')[0].total, 50000);
  const unpaidOpening = receivablesAging([{ ...c, _payments: [] }], [trip(1, '2026-11-25')], '2026-11-30')[0];
  assert.deepEqual([unpaidOpening.due, unpaidOpening.over, unpaidOpening.oldest], [50000, 10000, '']);
  for (const r of receivablesAging(clients, trips, '2026-12-24')) assert.equal(r.due + r.d30 + r.d60 + r.over, r.total);
});

test('a filter in dates and in words', () => {
  assert.deepEqual(periodRange({ mo: '2026-02' }), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(periodRange({ yr: '2026' }), { from: '2026-01-01', to: '2026-12-31' });
  assert.deepEqual(periodRange({ from: '2026-11-05' }), { from: '2026-11-05', to: '' });
  assert.deepEqual(['2026-11', ''].map(mo => periodName({ mo })), ['November 2026', 'All time']);
  assert.equal(periodName({ from: '2026-11-01', to: '2026-11-15' }), '1 Nov 2026 to 15 Nov 2026');
  assert.equal(periodName({ to: '2026-11-15' }), 'Up to 15 Nov 2026');
});

test('the cash register starts from the cash that was there before', () => {
  const rows = withRunningBalance([{ id: 1, date: '2026-11-02', type: 'out', amt: 300 }, { id: 2, date: '2026-11-01', type: 'in', amt: 1000 }], 500);
  assert.deepEqual(rows.map(e => e.balance), [1500, 1200]);
});
