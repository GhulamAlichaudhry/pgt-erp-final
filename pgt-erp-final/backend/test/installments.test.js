import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanInstallment, cleanLoan, INSTALLMENT_HEAD, installmentDesc, installmentDue, loanProgress, nextMonth } from '../../frontend/src/lib/installments.js';
import { companyProfit, LOAN_PAYMENTS } from '../../frontend/src/lib/companyProfit.js';
import { ASSET_CATEGORIES, assetNeeds, assetPaymentSummary, assetPaymentTotals, assetTable } from '../../frontend/src/lib/assets.js';
import { withDetails } from '../lib/assetRows.js';
import { TABLES } from '../lib/backup.js';

const today = '2026-12-30';
const loan = { bank: 'Meezan Bank', monthly: 150000, months: 36, firstMonth: '2026-03', loanAmount: 0, closed: false };
const pay = (forMonth, amount = 150000, extra = false, paidOn = `${forMonth}-12`) => ({ forMonth, amount, extra, paidOn });

test('loan details need a bank and a monthly amount; the rest is optional', () => {
  assert.match(cleanLoan({ monthly: 1000 }).error, /bank/);
  assert.match(cleanLoan({ bank: 'HBL', monthly: '0' }).error, /monthly/);
  assert.match(cleanLoan({ bank: 'HBL', monthly: 'abc' }).error, /monthly/);
  assert.match(cleanLoan({ bank: 'HBL', monthly: 1000, months: '2.5' }).error, /whole number/);
  assert.match(cleanLoan({ bank: 'HBL', monthly: 1000, firstMonth: '2026-13' }).error, /not a real month/);
  const { data } = cleanLoan({ bank: '  Meezan   Bank ', monthly: '150,000', months: '', loanAmount: '' });
  assert.deepEqual([data.bank, data.monthly, data.months, data.loanAmount, data.firstMonth, data.closed], ['Meezan Bank', 150000, 0, 0, null, false]);
});

test('an installment needs its month, a real paid date that is not in the future, and an amount', () => {
  const ok = { forMonth: '2026-12', paidOn: '2026-12-13', amount: '150,000' };
  assert.match(cleanInstallment({ ...ok, forMonth: '' }, { today }).error, /month/);
  assert.match(cleanInstallment({ ...ok, paidOn: '2026-02-30' }, { today }).error, /date it was paid/);
  assert.match(cleanInstallment({ ...ok, paidOn: '2026-12-31' }, { today }).error, /future/);
  assert.match(cleanInstallment({ ...ok, amount: '0' }, { today }).error, /amount/);
  assert.match(cleanInstallment({ ...ok, forMonth: '2027-03' }, { today }).error, /too far ahead/);
  assert.equal(cleanInstallment({ ...ok, forMonth: '2027-01' }, { today }).data.forMonth, '2027-01'); // next month, paid early
  const { data } = cleanInstallment({ ...ok, bank: ' ABL  0016 ', extra: 'on' }, { today });
  assert.deepEqual([data.amount, data.bank, data.extra, data.note], [150000, 'ABL 0016', true, null]);
});

test('the Cash Flow entry says which vehicle and which month', () => {
  assert.equal(installmentDesc({ id: 4, name: 'Isuzu 22 W', serial: 'CBN-288' }, { forMonth: '2026-12' }), 'Installment December 2026 · PGT-004 Isuzu 22 W (CBN-288)');
  assert.equal(installmentDesc({ id: 12, name: 'MG Car' }, { forMonth: '2027-01', extra: true }), 'Extra payment January 2027 · PGT-012 MG Car');
  assert.equal(nextMonth('2026-12'), '2027-01');
});

test('company profit takes off the whole installment, on its own line, in the month it was paid', () => {
  assert.deepEqual(LOAN_PAYMENTS, [INSTALLMENT_HEAD]);
  const expenses = [
    { date: '2026-12-13', cat: INSTALLMENT_HEAD, amt: 150000, type: 'out' },
    { date: '2027-01-02', cat: INSTALLMENT_HEAD, amt: 150000, type: 'out', desc: 'Installment December 2026, paid late' },
    { date: '2026-12-05', cat: 'Office Rent', amt: 50000, type: 'out' },
  ];
  const dec = companyProfit({ tripProfit: 1000000, expenses, inPeriod: d => d.startsWith('2026-12') });
  assert.equal(dec.loans, 150000);
  assert.equal(dec.office, 50000); // installments are not office expenses
  assert.equal(dec.costs, 200000);
  assert.equal(dec.net, 800000);
  const jan = companyProfit({ tripProfit: 0, expenses, inPeriod: d => d.startsWith('2027-01') });
  assert.equal(jan.loans, 150000); // paid in January, so January carries it
  const none = companyProfit({ tripProfit: 500, expenses: [], inPeriod: () => true });
  assert.equal(none.loans, 0);
  assert.equal(none.net, 500);
});

test('progress counts months written, and what is left when the loan is known', () => {
  const list = [pay('2026-03'), pay('2026-04'), pay('2026-04', 50000, true)];
  const p = loanProgress(loan, list);
  assert.deepEqual([p.count, p.paid, p.planned, p.left, p.monthsLeft, p.next, p.finished], [2, 350000, 5400000, 5050000, 34, '2026-05', false]);
  assert.equal(loanProgress({ ...loan, loanAmount: 4000000 }, list).left, 3650000);
  assert.equal(loanProgress({ ...loan, months: 0 }, list).left, null); // nothing known to count down from
  assert.equal(loanProgress({ ...loan, months: 2 }, list).finished, true);
  assert.equal(loanProgress(loan, []).next, '2026-03');
});

test('the reminder starts on the 10th, is late after the 15th, and stops once the month is written', () => {
  assert.equal(installmentDue(loan, [], '2026-12-09'), null);
  assert.deepEqual(installmentDue(loan, [], '2026-12-10'), { k: 'due', ym: '2026-12', t: 'December 2026 installment not written yet' });
  assert.equal(installmentDue(loan, [], '2026-12-15').k, 'due');
  assert.equal(installmentDue(loan, [], '2026-12-16').k, 'late');
  assert.equal(installmentDue(loan, [pay('2026-12')], '2026-12-20'), null);
  assert.equal(installmentDue(loan, [pay('2026-12', 1000, true)], '2026-12-20').k, 'late'); // an extra payment is not the month's installment
  assert.equal(installmentDue({ ...loan, firstMonth: '2027-02' }, [], '2026-12-20'), null);
  assert.equal(installmentDue({ ...loan, closed: true }, [], '2026-12-20'), null);
  assert.equal(installmentDue({ ...loan, months: 1 }, [pay('2026-03')], '2026-12-20'), null);
  assert.equal(installmentDue(null, [], '2026-12-20'), null);
});

test('a vehicle whose installment is late needs attention, next to its other reasons', () => {
  const a = { status: 'In use', loan, installments: [], dueDate: '2027-01-05', dueKind: 'Insurance' };
  const why = assetNeeds(a, { today: '2026-12-20' });
  assert.deepEqual(why.map(w => w.k), ['due', 'loan']);
  assert.equal(why[1].cls, 'late');
  assert.deepEqual(assetNeeds({ ...a, status: 'Sold', goneDate: '2026-12-01' }, { today: '2026-12-20' }), []);
});

test('each asset comes with its loan and installments, and the register adds the installments up', async () => {
  const db = {
    assetEvent: { findMany: async () => [] },
    staff: { findMany: async () => [] },
    vehicleLoan: { findMany: async () => [{ assetId: 2, ...loan }] },
    assetInstallment: { findMany: async () => [{ id: 1, assetId: 2, ...pay('2026-12') }, { id: 2, assetId: 2, ...pay('2026-11') }] },
  };
  const { data } = await withDetails(db, [{ id: 1, name: 'Laptop', qty: 1, status: 'In use', category: 'Computers & printers' }, { id: 2, name: 'Isuzu', qty: 1, status: 'In use', category: '22 W Vehicle' }]);
  assert.equal(data[0].loan, null);
  assert.deepEqual(data[0].installments, []);
  assert.equal(data[1].loan.bank, 'Meezan Bank');
  assert.equal(data[1].installmentsPaid, 300000);
  const table = assetTable(data);
  const col = table.cols.findIndex(([n]) => n === 'Payments recorded');
  assert.ok(table.rows.every(r => r.length === table.cols.length) && table.total.length === table.cols.length);
  assert.equal(table.total[col], 300000);
});

test('loans and installments are in the daily backup, after the assets and Cash Flow they point to', () => {
  assert.ok(TABLES.indexOf('vehicleLoan') > TABLES.indexOf('asset'));
  assert.ok(TABLES.indexOf('assetInstallment') > TABLES.indexOf('asset'));
  assert.ok(TABLES.indexOf('assetInstallment') > TABLES.indexOf('expense'));
});

// ── A vehicle bought from a person: a price, a down payment, then any amount on any date ──
const seller = { kind: 'person', bank: 'Haji Aslam', price: 7500000, monthly: 0, months: 0, closed: false };

test('a private seller needs a name and the full price, and no monthly amount', () => {
  assert.match(cleanLoan({ kind: 'person', price: 7500000 }).error, /name of the person/);
  assert.match(cleanLoan({ kind: 'person', bank: 'Haji Aslam' }).error, /full price/);
  const { data } = cleanLoan({ kind: 'person', bank: ' Haji  Aslam ', price: '7,500,000', months: '36', firstMonth: '2026-03', loanAmount: '9' });
  assert.deepEqual([data.kind, data.bank, data.price, data.monthly, data.months, data.firstMonth, data.loanAmount], ['person', 'Haji Aslam', 7500000, 0, 0, null, 0]);
  assert.equal(cleanLoan({ bank: 'HBL', monthly: 1000, price: 5 }).data.price, 0); // a bank loan keeps no price
});

test('a payment to a person needs only a date and an amount; the month comes from the date', () => {
  const { data } = cleanInstallment({ paidOn: '2026-12-02', amount: '250,000', forMonth: '' }, { today, loan: seller });
  assert.deepEqual([data.forMonth, data.amount, data.kind, data.extra, data.recordOnly], ['2026-12', 250000, 'installment', false, false]);
  assert.equal(cleanInstallment({ paidOn: '2026-02-25', amount: 2000000, kind: 'down', recordOnly: true }, { today, loan: seller }).data.kind, 'down');
  assert.equal(cleanInstallment({ forMonth: '2026-12', paidOn: '2026-12-02', amount: 5, kind: 'down' }, { today, loan }).data.kind, 'installment'); // no down payment on a bank loan
  assert.equal(installmentDesc({ id: 3, name: 'Toyota Revo', serial: 'AABK-492' }, { kind: 'down' }, seller), 'Down payment to Haji Aslam · PGT-003 Toyota Revo (AABK-492)');
  assert.equal(installmentDesc({ id: 3, name: 'Toyota Revo' }, { kind: 'installment' }, seller), 'Payment to Haji Aslam · PGT-003 Toyota Revo');
});

test('what is left of the price counts the down payment and every payment, recorded-only ones too', () => {
  const list = [{ kind: 'down', amount: 2000000, recordOnly: true }, { kind: 'installment', amount: 300000 }, { kind: 'installment', amount: 450000 }];
  const p = loanProgress(seller, list);
  assert.deepEqual([p.paid, p.down, p.count, p.left, p.finished, p.next], [2750000, 2000000, 2, 4750000, false, null]);
  assert.equal(loanProgress(seller, [{ kind: 'down', amount: 7500000 }]).finished, true);
});

test('a person is never reminded, whatever the day', () => {
  assert.equal(installmentDue(seller, [], '2026-12-20'), null);
  assert.deepEqual(assetNeeds({ status: 'In use', loan: seller, installments: [] }, { today: '2026-12-28' }), []);
});

test('every asset category uses the same purchase-payment summary, including record-only payments', () => {
  for (const category of [...ASSET_CATEGORIES, '22 W Vehicle', 'Custom category']) {
    const item = { category, cost: 700000, supplier: 'Merchant' };
    assert.deepEqual(assetPaymentSummary(item), { key: 'unrecorded', label: 'Not recorded', paid: null, left: null, seller: 'Merchant' });
    const partial = { ...item, loan: { kind: 'person', bank: 'Merchant', price: 700000 }, installments: [{ kind: 'down', amount: 200000, recordOnly: true }, { amount: 100000 }] };
    assert.deepEqual(assetPaymentSummary(partial), { key: 'pending', label: 'Part paid', paid: 300000, left: 400000, seller: 'Merchant' });
    assert.equal(assetPaymentSummary({ ...partial, installments: [...partial.installments, { amount: 400000 }] }).label, 'Fully paid');
    assert.equal(assetPaymentSummary({ ...partial, loan: { ...partial.loan, closed: true } }).key, 'review');
    assert.equal(assetPaymentSummary({ ...partial, installments: [{ amount: 750000 }] }).key, 'review');
  }
});

test('register totals and exports distinguish an unknown payment history from a recorded zero balance', () => {
  const rows = [
    { id: 1, name: 'Furniture', category: 'Furniture', cost: 700000, qty: 1, status: 'In use' },
    { id: 2, name: 'Laptop', category: 'Computers & printers', qty: 1, status: 'In use', loan: { kind: 'person', bank: 'Shop', price: 100000 }, installments: [{ kind: 'down', amount: 100000, recordOnly: true }] },
    { id: 3, name: 'Equipment', category: 'Office equipment', qty: 1, status: 'In use', loan: { bank: 'Bank', monthly: 5000 }, installments: [pay('2026-12', 5000)] },
  ];
  assert.deepEqual(assetPaymentTotals(rows), { records: 3, recorded: 2, unrecorded: 1, paid: 105000, knownLeft: 0, knownCount: 1 });
  const table = assetTable(rows);
  const col = name => table.cols.findIndex(([n]) => n === name);
  assert.equal(table.rows[0][col('Recorded balance')], null);
  assert.equal(table.rows[1][col('Recorded balance')], 0);
  assert.equal(table.rows[2][col('Recorded balance')], null);
  assert.equal(table.total[col('Payments recorded')], 105000);
  assert.equal(table.total[col('Payment status')], '1 not recorded');
  assert.ok(table.rows.every(r => r.length === table.cols.length) && table.total.length === table.cols.length);
});
