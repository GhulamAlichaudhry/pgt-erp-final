// Rules for Limited Entry users, without a database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITED, LIMITED_HEADS, cleanLimits, limitedMayCall, limitedPages, limitsOf, limitsSummary, mayEditTrips, mayUseHead, mayUseProvince,
} from '../../frontend/src/lib/limits.js';
import { OFFICE_EXPENSES, DIRECTOR_PAY } from '../../frontend/src/lib/companyProfit.js';
import { INSTALLMENT_HEAD } from '../../frontend/src/lib/installments.js';

const mubashir = { expenses: { heads: [...OFFICE_EXPENSES, 'Mehar Yasin Medical Camp'] } };
const basharat = { trips: { provinces: ['Punjab'] } };

test('limits keep only known heads and provinces, in a fixed order', () => {
  assert.deepEqual(cleanLimits({ expenses: { heads: ['Fuel', 'Fuel', 'Cash Received', 'Stationery', ' Courier '] } }),
    { expenses: { heads: ['Stationery', 'Courier', 'Fuel'] } });
  assert.deepEqual(cleanLimits({ trips: { provinces: ['Sindh', 'Mars', 'Punjab'] } }), { trips: { provinces: ['Punjab', 'Sindh'] } });
  assert.equal(cleanLimits({}), null);
  assert.equal(cleanLimits(null), null);
  assert.equal(cleanLimits({ expenses: { heads: [] }, trips: { provinces: [] } }), null);
});

test('money coming in, drawings, salaries and installments can never be given', () => {
  for (const h of ['Cash Received', 'Bank Withdrawal', 'Bank Deposit', 'Salaries', INSTALLMENT_HEAD, ...DIRECTOR_PAY]) {
    assert.ok(!LIMITED_HEADS.includes(h), h);
  }
  assert.ok(LIMITED_HEADS.includes('Mehar Yasin Medical Camp'));
  for (const h of OFFICE_EXPENSES) assert.ok(LIMITED_HEADS.includes(h), h);
});

test('limits count only for a Limited Entry user', () => {
  assert.deepEqual(limitsOf({ role: LIMITED, limits: basharat }), basharat);
  assert.equal(limitsOf({ role: 'Super Admin', limits: basharat }), null);
  assert.equal(limitsOf({ role: LIMITED, limits: null }), null);
});

test('pages follow the limits', () => {
  assert.deepEqual(limitedPages(mubashir), ['expenses']);
  assert.deepEqual(limitedPages(basharat), ['trips']);
  assert.deepEqual(limitedPages({ ...mubashir, ...basharat }), ['trips', 'expenses']);
  assert.deepEqual(limitedPages(null), []);
  assert.equal(limitsSummary(basharat), 'Trips: Punjab');
  assert.equal(limitsSummary(mubashir), 'Cash Flow: 11 heads');
});

test('a limited user may call only the addresses of their pages', () => {
  const ok = (m, p, l) => limitedMayCall(m, p, l);
  assert.ok(ok('GET', '/v1/auth/me', null));
  assert.ok(ok('GET', '/v1/expenses', mubashir));
  assert.ok(ok('POST', '/v1/expenses', mubashir));
  assert.ok(!ok('DELETE', '/v1/expenses/5', mubashir));
  assert.ok(!ok('GET', '/v1/trips', mubashir));
  assert.ok(!ok('GET', '/v1/expenses', basharat));
  assert.ok(ok('GET', '/v1/trips', basharat));
  assert.ok(ok('GET', '/v1/trips/12', basharat));
  assert.ok(ok('POST', '/v1/trips/', basharat));
  assert.ok(!ok('GET', '/v1/trips/recycle', basharat));
  assert.ok(!ok('GET', '/v1/trips/paid-suggestions', basharat));
  assert.ok(!ok('PUT', '/v1/trips/12', basharat));
  assert.ok(!ok('PATCH', '/v1/trips/12/status', basharat));
  assert.ok(!ok('DELETE', '/v1/trips/12', basharat));
  assert.ok(ok('GET', '/v1/clients', basharat));
  assert.ok(!ok('GET', '/v1/clients/3/ledger', basharat));
  assert.ok(!ok('POST', '/v1/clients', basharat));
  for (const p of ['/v1/reports/pnl', '/v1/payments', '/v1/users', '/v1/staff', '/v1/assets', '/v1/agent/quick', '/v1/admin/backups']) {
    assert.ok(!ok('GET', p, { ...mubashir, ...basharat }), p);
  }
});

test('heads and provinces are checked one by one', () => {
  assert.ok(mayUseHead(mubashir, 'Fuel'));
  assert.ok(mayUseHead(mubashir, 'Mehar Yasin Medical Camp'));
  assert.ok(!mayUseHead(mubashir, 'Charity / Zakat'));
  assert.ok(!mayUseHead(basharat, 'Fuel'));
  assert.ok(mayUseProvince(basharat, 'Punjab'));
  assert.ok(mayUseProvince(basharat, undefined)); // a trip with no province is a Punjab trip
  assert.ok(!mayUseProvince(basharat, 'Sindh'));
  assert.ok(!mayUseProvince(mubashir, 'Punjab'));
});

test('trip editing and the Vendors page are given only when ticked', () => {
  const both = { trips: { provinces: ['Punjab'], edit: true }, vendors: true };
  assert.deepEqual(cleanLimits({ trips: { provinces: ['Punjab'], edit: true }, vendors: true, junk: 1 }), both);
  assert.deepEqual(cleanLimits({ trips: { provinces: ['Punjab'], edit: 'yes' }, vendors: 1 }), basharat);
  assert.deepEqual(cleanLimits({ trips: { provinces: [], edit: true } }), null); // editing needs a province
  assert.deepEqual(cleanLimits({ vendors: true }), { vendors: true });
  assert.deepEqual(limitedPages(both), ['trips', 'vendors']);
  assert.deepEqual(limitedPages({ ...both, ...mubashir }), ['trips', 'vendors', 'expenses']);
  assert.equal(limitsSummary(both), 'Trips: Punjab (can edit) · Vendors');
  assert.ok(mayEditTrips(both));
  assert.ok(!mayEditTrips(basharat));

  const ok = (m, p, l) => limitedMayCall(m, p, l);
  assert.ok(ok('PUT', '/v1/trips/12', both));
  assert.ok(ok('PATCH', '/v1/trips/12/status', both));
  assert.ok(!ok('DELETE', '/v1/trips/12', both));
  assert.ok(!ok('POST', '/v1/trips/recycle/12/restore', both));
  assert.ok(!ok('POST', '/v1/trips/mark-paid', both));
  assert.ok(ok('GET', '/v1/vendors/4/statement', both));
  assert.ok(ok('POST', '/v1/vendors', both));
  assert.ok(ok('GET', '/v1/payments', both));
  assert.ok(!ok('POST', '/v1/payments', both));
  assert.ok(!ok('PUT', '/v1/payments/3', both));
  assert.ok(!ok('PUT', '/v1/vendors/4', both));
  assert.ok(!ok('DELETE', '/v1/vendors/4', both));
  assert.ok(!ok('POST', '/v1/vendors/4/merge', both));
  assert.ok(!ok('GET', '/v1/vendors/4/statement', basharat));
  assert.ok(!ok('GET', '/v1/payments', basharat));
});
