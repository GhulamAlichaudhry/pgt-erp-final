import test from 'node:test';
import assert from 'node:assert/strict';
import { companyProfit } from '../../frontend/src/lib/companyProfit.js';
import { advanceOn, missingPayrollMonths, monthDays, monthKey, monthLabel, monthsText, payrollRows, salaryDate, settleLines, shiftMonth } from '../../frontend/src/lib/payrollMonth.js';

const today = '2026-12-23';

test('month labels match the ones already saved, and convert both ways', () => {
  for (let i = 0; i < 14; i++) {
    const ym = shiftMonth('2026-12', -i);
    const saved = new Date(`${ym}-15T12:00:00Z`).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    assert.equal(monthLabel(ym), saved);
    assert.equal(monthKey(saved), ym);
    assert.equal(monthKey(ym), ym);
  }
  for (const bad of ['', null, undefined, '2026-13', '2026-00', 'Sept 2026', 'December', 'December 26', '2026-9']) assert.equal(monthKey(bad), null);
  assert.deepEqual(monthDays('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('a salary counts in the month worked, however late it was paid', () => {
  assert.equal(salaryDate({ month: 'September 2026', date: '2026-10-05' }), '2026-09-30');
  assert.equal(salaryDate({ month: 'September 2026', date: '2026-12-23' }), '2026-09-30');
  assert.equal(salaryDate({ month: 'December 2026', date: '2026-12-23' }), '2026-12-23');
  assert.equal(salaryDate({ month: 'something else', date: '2026-12-23' }), '2026-12-23');
  const payroll = [{ month: 'September 2026', date: '2026-10-05', gross: 90000, net: 90000 }];
  const inMonth = m => d => d.slice(0, 7) === m;
  assert.equal(companyProfit({ tripProfit: 300000, payroll, inPeriod: inMonth('2026-09') }).net, 210000);
  assert.equal(companyProfit({ tripProfit: 300000, payroll, inPeriod: inMonth('2026-10') }).net, 300000);
});

test('finished months with trips but no salaries are named; the current month is not', () => {
  const trips = ['2026-08-02', '2026-09-10', '2026-10-10', '2026-11-10', '2026-12-10'].map(date => ({ date }));
  const base = { trips, today };
  assert.deepEqual(missingPayrollMonths(base), ['2026-08', '2026-09', '2026-10', '2026-11']);
  assert.deepEqual(missingPayrollMonths({ ...base, payroll: [{ month: 'October 2026', date: '2026-11-04' }] }), ['2026-08', '2026-09', '2026-11']);
  assert.deepEqual(missingPayrollMonths({ ...base, from: '2026-09-01', to: '2026-10-31' }), ['2026-09', '2026-10']);
  assert.deepEqual(missingPayrollMonths({ ...base, from: '2026-12-01', to: '2026-12-31' }), []);
  // Salaries typed by hand count as entered. The entry payroll posts itself does not.
  assert.deepEqual(missingPayrollMonths({ ...base, expenses: [{ date: '2026-09-30', cat: 'Salaries', desc: 'Ali salary', amt: 5, type: 'out' }] }), ['2026-08', '2026-10', '2026-11']);
  assert.deepEqual(missingPayrollMonths({ ...base, expenses: [{ date: '2026-09-30', cat: 'Salaries', desc: 'Payroll August 2026 — 3 staff', amt: 5, type: 'out' }] }), ['2026-08', '2026-09', '2026-10', '2026-11']);
});

test('month names read naturally in English and Urdu', () => {
  assert.equal(monthsText(['2026-11', '2026-09', '2026-10']), 'September, October and November 2026');
  assert.equal(monthsText(['2026-09']), 'September 2026');
  assert.equal(monthsText(['2025-12', '2026-01']), 'December 2025 and January 2026');
  assert.equal(monthsText(['2026-07', '2026-08', '2026-09', '2026-10']), '4 months between July 2026 and October 2026');
  assert.equal(monthsText(['2026-09', '2026-10', '2026-11'], 'ur'), 'ستمبر، اکتوبر اور نومبر 2026');
  assert.equal(monthsText([]), '');
});

test('a past month recovers only the advance that existed then', () => {
  const ali = { id: 'E1', advance: 15000 };
  const records = [{ staffId: 'E1', date: '2026-10-12', amount: 10000, type: 'advance' }, { staffId: 'E1', date: '2026-12-04', amount: 5000, type: 'advance' }, { staffId: 'E2', date: '2026-10-01', amount: 900, type: 'advance' }];
  assert.equal(advanceOn(ali, records, '2026-09-30'), 0);
  assert.equal(advanceOn(ali, records, '2026-10-31'), 10000);
  assert.equal(advanceOn(ali, records, today), 15000);
  // Already repaid later: nothing is left to recover from the old month.
  assert.equal(advanceOn({ id: 'E1', advance: 0 }, [{ staffId: 'E1', date: '2026-11-20', amount: 10000, type: 'repayment' }], '2026-10-31'), 0);
});

test('past months list people who left or joined later, without ticking them', () => {
  const staff = [
    { id: 'E1', name: 'Ali', status: 'Active', salary: 40000, deduction: 0, advance: 60000, joinDate: '2025-01-01' },
    { id: 'E2', name: 'Kamran', status: 'Active', salary: 60000, deduction: 2000, advance: 0, joinDate: '2026-11-10' },
    { id: 'E3', name: 'Old', status: 'Inactive', salary: 30000, joinDate: null },
    { id: 'E4', name: 'Gone', status: 'Deleted', salary: 30000 },
  ];
  const sep = payrollRows({ staff, ym: '2026-09', date: '2026-09-30', today });
  assert.deepEqual(sep.map(r => [r.staffId, r.include, r.joinedLater]), [['E1', true, false], ['E2', false, true], ['E3', false, false]]);
  assert.equal(sep[0].advanceDeducted, 40000); // never more than the salary
  assert.equal(payrollRows({ staff, ym: '2026-11', date: '2026-11-30', today })[1].joined, '2026-11-10');
  // This month works as it always has: active people only, all of them.
  const dec = payrollRows({ staff, ym: '2026-12', date: today, today });
  assert.deepEqual(dec.map(r => [r.staffId, r.include]), [['E1', true], ['E2', true]]);
});

test('amounts sent from the screen are checked before anything is saved', () => {
  const rows = [
    { staffId: 'E1', name: 'Ali', include: true, gross: 40000, otherDeduction: 0, advanceDeducted: 10000, advanceNow: 10000, position: '', bank: '', acc: '' },
    { staffId: 'E3', name: 'Old', include: false, gross: 30000, otherDeduction: 0, advanceDeducted: 0, advanceNow: 0, position: 'Helper', bank: 'HBL', acc: '1' },
  ];
  assert.deepEqual(settleLines(rows).map(l => [l.staffId, l.net]), [['E1', 30000]]);
  const line = (o = {}) => [{ staffId: 'E3', gross: 25000, otherDeduction: 1000, advanceDeducted: 0, ...o }];
  assert.deepEqual(settleLines(rows, line())[0], { staffId: 'E3', staffName: 'Old', position: 'Helper', gross: 25000, advanceDeducted: 0, otherDeduction: 1000, net: 24000, bank: 'HBL', acc: '1' });
  for (const [bad, message] of [
    [[], /at least one/], ['x', /at least one/], [line({ staffId: 'E9' }), /removed/], [[...line(), ...line()], /twice/],
    [line({ gross: -1 }), /whole amounts/], [line({ gross: 1.5 }), /whole amounts/], [line({ gross: '' }), /whole amounts/], [line({ gross: null }), /whole amounts/], [line({ gross: 'abc' }), /whole amounts/],
    [line({ otherDeduction: 26000 }), /more than the salary/], [line({ advanceDeducted: 1 }), /only Rs 0/],
    [[{ staffId: 'E1', gross: 40000, otherDeduction: 0, advanceDeducted: 10001 }], /only Rs 10,000/],
  ]) assert.throws(() => settleLines(rows, bad), message);
});
