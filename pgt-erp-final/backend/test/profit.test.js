import test from 'node:test';
import assert from 'node:assert/strict';
import { companyProfit } from '../../frontend/src/lib/companyProfit.js';
import { payrollRunsNotInExpenses, withRunningBalance } from '../../frontend/src/lib/payrollCash.js';
import { buildClientLedger, buildVendorLedger } from '../../frontend/src/lib/statement.js';
import { buildClientCreditHeat } from '../../frontend/src/lib/insights.js';
import { computeClientBalance, tripClientBilled } from '../lib/balances.js';

const run = { id: 1, month: 'October 2026', date: '2026-10-31', gross: 50000, net: 44000, paid: 44000 };
const posted = { id: 9, date: '2026-10-31', type: 'out', cat: 'Salaries', desc: 'Payroll October 2026 — 1 staff', amt: 44000 };

test('company profit subtracts salaries, directors and office costs, and only lists the rest', () => {
  const p = companyProfit({
    tripProfit: 200000,
    payroll: [run],
    expenses: [
      posted,
      { date: '2026-10-02', type: 'out', cat: 'Salaries', desc: 'Temporary driver', amt: 6000 },
      { date: '2026-10-03', type: 'out', cat: 'Office Rent', amt: 30000 },
      { date: '2026-10-04', type: 'in', cat: 'Office Rent', amt: 5000 },
      { date: '2026-10-05', type: 'out', cat: 'Drawing - Faiz Ahmed Faiz', amt: 20000 },
      { date: '2026-10-06', type: 'out', cat: 'Charity / Zakat', amt: 7000 },
      { date: '2026-10-07', type: 'out', cat: 'Staff Advances', amt: 8000 },
      { date: '2026-09-07', type: 'out', cat: 'Fuel', amt: 99999 },
    ],
    inPeriod: d => d.startsWith('2026-10'),
  });
  assert.deepEqual([p.salaries, p.directors, p.office, p.held, p.net], [56000, 20000, 25000, 7000, 99000]);
});

test('a payroll run already in the expense register is not counted again in cash flow', () => {
  assert.equal(payrollRunsNotInExpenses([run], [posted]).length, 0);
  assert.equal(payrollRunsNotInExpenses([run], []).length, 1);
  assert.equal(payrollRunsNotInExpenses([run, { ...run, id: 2 }], [posted]).length, 1);
});

test('register balance follows dates, not entry order', () => {
  const rows = withRunningBalance([{ id: 1, date: '2026-10-05', type: 'out', amt: 30 }, { id: 2, date: '2026-10-01', type: 'in', amt: 100 }]);
  assert.deepEqual(rows.map(r => r.balance), [100, 70]);
});

test('ledgers run in date order, show a credit opening balance, and close on the live balance', () => {
  const client = { id: 1, name: 'A', ob: -500 };
  const trips = [{ id: 1, client: 'A', status: 'Delivered', date: '2026-10-10', cFreight: 1000, weightStationCharges: 50, isGSTInvoice: true, invoiceTotal: 1100 }];
  const pays = [{ id: 1, clientId: 1, date: '2026-10-01', amount: 200 }];
  const rows = buildClientLedger(client, trips, pays);
  assert.deepEqual(rows.map(r => r.vno.slice(0, 3)), ['OB', 'REC', 'INV']);
  assert.deepEqual(rows.map(r => r.balance), [-500, -700, 450]);
  assert.equal(rows.at(-1).balance, computeClientBalance(client, trips, pays));
  assert.equal(tripClientBilled(trips[0]), 1150);
  assert.equal(buildVendorLedger({ id: 2, name: 'V', ob: 300 }, [], []).at(-1).balance, 300);
});

test('credit aging counts from the oldest unpaid trip, not the first trip ever', () => {
  const day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const trips = [
    { client: 'A', status: 'Paid', date: day(400), cFreight: 100000 },
    { client: 'A', status: 'Delivered', date: day(5), cFreight: 100000 },
  ];
  const [row] = buildClientCreditHeat([{ id: 1, name: 'A', balance: 100000, creditDays: 30 }], trips);
  assert.equal(row.band, 'ok');
  assert.ok(row.daysOut <= 6);
});
