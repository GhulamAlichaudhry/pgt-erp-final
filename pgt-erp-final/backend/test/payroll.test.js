import test from 'node:test';
import assert from 'node:assert/strict';
import { companyProfit } from '../../frontend/src/lib/companyProfit.js';
import { advanceOn, monthDays, monthKey, monthLabel, monthsText, namedMonth, payrollGaps, payrollNote, payrollRows, salariesDue, salaryDate, settleLines, shiftMonth, typedSalaryDate } from '../../frontend/src/lib/payrollMonth.js';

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

const months = gaps => gaps.map(g => g.ym);
const typed = (date, desc, amt = 90000) => ({ date, desc, amt, cat: 'Salaries', type: 'out' });

test('finished months with trips but no payroll are named; the current month is not', () => {
  const trips = ['2026-08-02', '2026-09-10', '2026-10-10', '2026-11-10', '2026-12-10'].map(date => ({ date }));
  const base = { trips, today };
  assert.deepEqual(months(payrollGaps(base)), ['2026-08', '2026-09', '2026-10', '2026-11']);
  const october = [{ month: 'October 2026', date: '2026-11-04' }];
  assert.deepEqual(months(payrollGaps({ ...base, payroll: october })), ['2026-08', '2026-09', '2026-11']);
  assert.deepEqual(months(payrollGaps({ ...base, from: '2026-09-01', to: '2026-10-31' })), ['2026-09', '2026-10']);
  assert.deepEqual(months(payrollGaps({ ...base, from: '2026-12-01', to: '2026-12-31' })), []);
  // An office that types every salary by hand and never runs payroll has nothing missing for that month.
  assert.deepEqual(months(payrollGaps({ ...base, expenses: [typed('2026-09-30', 'Ali salary')] })), ['2026-08', '2026-10', '2026-11']);
  // Once payroll is used, a typed entry is shown beside the month instead of hiding it.
  const both = payrollGaps({ ...base, payroll: october, expenses: [typed('2026-12-01', 'Salary for the month of November 2026', 350000), typed('2026-09-30', 'Payroll August 2026 — 3 staff')] });
  assert.deepEqual(both.map(g => [g.ym, g.typed.map(e => e.amt)]), [['2026-08', []], ['2026-09', []], ['2026-11', [350000]]]);
});

test('two payrolls in one month point to the month before, and it is not offered again', () => {
  const trips = ['2026-06-02', '2026-07-10', '2026-08-10'].map(date => ({ date }));
  const first = { id: 1, month: 'July 2026', date: '2026-07-01', gross: 509000 }; const second = { id: 2, month: 'July 2026', date: '2026-07-31', gross: 489000 };
  const gaps = payrollGaps({ trips, payroll: [second, first], today });
  assert.deepEqual(gaps.map(g => [g.ym, g.maybe?.id ?? null]), [['2026-06', 1], ['2026-08', null]]);
  assert.deepEqual(salariesDue({ trips, payroll: [second, first], today, to: '2026-08-31', staff: [{ id: 'A', status: 'Active', salary: 1000 }] }).map(g => g.ym), ['2026-08']);
  // One late payroll alone, or two at the end of a month, say nothing about the month before.
  assert.equal(payrollGaps({ trips, payroll: [first], today })[0].maybe, null);
  assert.equal(payrollGaps({ trips, payroll: [{ ...first, date: '2026-07-20' }, second], today })[0].maybe, null);
});

test('the month in a typed entry is read from its words', () => {
  const at = (date, desc) => namedMonth({ date, desc });
  assert.equal(at('2026-12-01', 'Salary for the month of November 2026'), '2026-11');
  assert.equal(at('2026-10-01', 'Salary for the Month of October 2026'), '2026-10');
  assert.equal(at('2026-11-01', 'Salary for the month of October-2026'), '2026-10');
  assert.equal(at('2026-09-01', 'Salary for the Month of Aug-2026'), '2026-08');
  assert.equal(at('2026-10-04', 'September salaries, cash'), '2026-09');
  assert.equal(at('2027-01-02', 'Dec salary'), '2026-12');
  assert.equal(at('2026-06-01', 'May salary'), '2026-05');
  for (const plain of ['Paid to Marwan', 'Paid to Salman Sweeper', 'may be paid later', 'Janab Akhtar salary', '', null, 'Salary March 2019']) assert.equal(at('2026-06-01', plain), null);
});

const people = [
  { id: 'A', status: 'Active', salary: 300000, joinDate: '2025-01-01' }, { id: 'B', status: 'Active', salary: 200000 },
  { id: 'C', status: 'Active', salary: 30000, joinDate: '2026-12-05' }, { id: 'D', status: 'Inactive', salary: 99000 },
];
const live = {
  trips: ['2026-09-10', '2026-10-10', '2026-11-10', '2026-12-10'].map(date => ({ date })), staff: people, today,
  payroll: [{ month: 'September 2026', date: '2026-09-29', gross: 500000 }],
  expenses: [
    ...['10', '11', '12'].flatMap(m => ['Faiz Ahmed Faiz', 'Muhammad Awais Ch'].map(d => ({ date: `2026-${m}-01`, cat: `Drawing - ${d}`, desc: 'Salary', amt: 350000, type: 'out' }))),
    typed('2026-10-01', 'Salary for the Month of October 2026', 350000), typed('2026-12-01', 'Salary for the month of November 2026', 350000),
  ],
};
const profitOf = (data, from = '2000-01-01', to = '9999-12-31') => companyProfit({ tripProfit: 0, ...data, due: salariesDue({ ...data, from, to }), inPeriod: d => d >= from && d <= to });

test('staff salaries leave the profit even when payroll is not run yet', () => {
  assert.deepEqual(salariesDue(live), [
    { ym: '2026-10', typed: 350000, full: 500000, amount: 150000 }, // the rest of the staff list; nothing counts twice
    { ym: '2026-11', typed: 350000, full: 500000, amount: 150000 },
    { ym: '2026-12', typed: 0, full: 530000, amount: 530000 },      // the running month, with the person who joined in it
  ]);
  const month = m => profitOf(live, `2026-${m}-01`, monthDays(`2026-${m}`).to);
  assert.deepEqual(['09', '10', '11', '12'].map(m => [month(m).salaries, month(m).directors]), [[500000, 0], [500000, 700000], [500000, 700000], [530000, 700000]]);
  // The months add up to the whole, so no salary is lost or counted twice.
  assert.equal(['09', '10', '11', '12'].reduce((sum, m) => sum + month(m).net, 0), profitOf(live).net);
  assert.equal(profitOf(live).net, -(500000 * 3 + 530000 + 700000 * 3));
});

test('running payroll replaces the expected salary, and only then', () => {
  const ran = { ...live, payroll: [...live.payroll, { month: 'October 2026', date: '2026-12-24', gross: 480000 }], expenses: live.expenses.filter(e => e.date !== '2026-10-01' || e.cat !== 'Salaries') };
  const october = profitOf(ran, '2026-10-01', '2026-10-31');
  assert.deepEqual([october.recorded, october.dueSalaries, october.salaries], [480000, 0, 480000]);
  assert.deepEqual(profitOf(ran).dueMonths, ['2026-11', '2026-12']);
});

test('the running month counts only when the filter covers it from its first day', () => {
  const due = (from, to) => salariesDue({ ...live, from, to }).map(g => g.ym);
  assert.deepEqual(due('2026-12-01', '2026-12-31'), ['2026-12']);
  assert.deepEqual(due('2026-12-01', today), ['2026-12']);
  assert.deepEqual(due('2026-12-20', today), []);
  assert.deepEqual(due('2026-12-01', '2026-12-10'), []);
  assert.deepEqual(due('2026-10-01', '2026-11-30'), ['2026-10', '2026-11']);
  assert.deepEqual(salariesDue({ ...live, today: '2026-12-31' }).map(g => g.ym), ['2026-10', '2026-11', '2026-12']);
  assert.deepEqual(salariesDue({ ...live, today: '2027-01-01' }).map(g => g.ym), ['2026-10', '2026-11', '2026-12'], 'December is finished, January has no trips yet');
});

test('a typed salary counts in the month it names, others on their date', () => {
  assert.equal(typedSalaryDate({ date: '2026-12-01', desc: 'Salary for the month of November 2026' }), '2026-11-30');
  assert.equal(typedSalaryDate({ date: '2026-04-02', desc: 'Paid to Salman Sweeper' }), '2026-04-02');
});

test('the note says what is subtracted, in English and Urdu', () => {
  assert.equal(payrollNote(salariesDue(live)), 'Payroll is not run yet for October, November and December 2026. Until then, Rs 1,530,000 of salaries from the staff list is subtracted for them (Rs 700,000 of it was typed by hand in Cash Flow).');
  assert.match(payrollNote(salariesDue(live), 'ur'), /^اکتوبر، نومبر اور دسمبر 2026 کا پے رول ابھی نہیں چلا۔ .*Rs 1,530,000/);
  assert.equal(payrollNote(salariesDue({ ...live, staff: [], expenses: [] }).slice(0, 1)), 'Payroll was not run for October 2026, so those salaries are not subtracted.');
  assert.equal(payrollNote([]), '');
});

test('month names read naturally in English and Urdu', () => {
  assert.equal(monthsText(['2026-11', '2026-09', '2026-10']), 'September, October and November 2026');
  assert.equal(monthsText(['2026-09']), 'September 2026');
  assert.equal(monthsText(['2025-12', '2026-01']), 'December 2025 and January 2026');
  assert.equal(monthsText(['2026-02', '2026-03', '2026-10', '2026-11']), 'February, March, October and November 2026');
  assert.equal(monthsText(['01', '02', '03', '04', '05', '06', '07'].map(m => `2026-${m}`)), '7 months between January 2026 and July 2026');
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

test('an advance with no date is never taken by itself from a past month', () => {
  const staff = [{ id: 'E1', name: 'Mazhar', status: 'Active', salary: 70000, advance: 116160 }, { id: 'E2', name: 'Ali', status: 'Active', salary: 40000, advance: 15000 }];
  const advances = [{ staffId: 'E2', date: '2026-10-12', amount: 10000, type: 'advance' }]; // 5,000 of Ali's balance has no date
  const pick = r => [r.advanceOwed, r.undated, r.advanceDeducted];
  assert.deepEqual(payrollRows({ staff, advances, ym: '2026-10', date: '2026-10-31', today }).map(pick), [[116160, 116160, 0], [15000, 5000, 10000]]);
  assert.deepEqual(payrollRows({ staff, advances, ym: '2026-09', date: '2026-09-30', today }).map(pick), [[116160, 116160, 0], [5000, 5000, 0]]);
  // This month still takes the full balance, as it always has.
  assert.deepEqual(payrollRows({ staff, advances, ym: '2026-12', date: today, today }).map(pick), [[116160, 0, 70000], [15000, 0, 15000]]);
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
  const given = [{ staffId: 'E1', date: '2026-08-01', amount: 60000, type: 'advance' }];
  assert.equal(payrollRows({ staff, advances: given, ym: '2026-09', date: '2026-09-30', today })[0].advanceDeducted, 40000); // never more than the salary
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
