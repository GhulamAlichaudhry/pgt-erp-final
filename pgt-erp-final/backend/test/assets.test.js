import '../server.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assetChanges, assetNeeds, assetNo, assetTable, assetTotals, cleanAsset, cleanRepair, serialKey } from '../../frontend/src/lib/assets.js';
import { withDetails } from '../lib/assetRows.js';
import { restoreBackup, TABLES } from '../lib/backup.js';

const today = '2026-12-29';
const clean = b => cleanAsset({ name: 'Dell laptop', ...b }, { today });

test('a record needs a name and sensible numbers and dates', () => {
  assert.match(cleanAsset({ name: '  ' }, { today }).error, /Write what it is/);
  assert.match(clean({ qty: '0' }).error, /Quantity/);
  assert.match(clean({ qty: '1.5' }).error, /Quantity/);
  assert.match(clean({ cost: '-5' }).error, /Cost/);
  assert.match(clean({ cost: 'abc' }).error, /Cost/);
  assert.match(clean({ cost: '3000000000' }).error, /Cost/);
  assert.match(clean({ buyDate: '2026-02-30' }).error, /not a real date/);
  assert.match(clean({ buyDate: '2027-01-01' }).error, /future/);
  assert.match(clean({ status: 'Sold', buyDate: '2026-05-01', goneDate: '2026-04-01' }).error, /before it was bought/);
});

test('what people really type is tidied', () => {
  const { data } = clean({ name: '  Dell   laptop ', cost: '95,000', qty: '', serial: 'N/A', status: 'nonsense', condition: '', dueKind: 'Insurance' });
  assert.deepEqual([data.name, data.cost, data.qty, data.serial, data.status, data.condition, data.category], ['Dell laptop', 95000, 1, null, 'In use', 'Good', 'Other']);
  assert.equal(data.dueKind, null); // a reminder without a date is no reminder
  assert.equal(serialKey(' sn-12 ab '), serialKey('SN12AB'));
});

test('selling needs no date, and coming back clears the sale', () => {
  const sold = clean({ status: 'Sold', goneAmount: '20,000' }).data;
  assert.deepEqual([sold.goneDate, sold.goneAmount], [today, 20000]);
  assert.equal(clean({ status: 'Lost', goneAmount: '500' }).data.goneAmount, 0);
  const back = cleanAsset({ ...sold, status: 'In use' }, { today }).data;
  assert.deepEqual([back.goneDate, back.goneAmount], [null, 0]);
});

test('attention: repair, near and passed dates, people who left; never for things that are gone', () => {
  const why = a => assetNeeds({ status: 'In use', ...a }, { today }).map(w => w.t);
  assert.deepEqual(why({}), []);
  assert.deepEqual(why({ status: 'Under repair' }), ['Under repair']);
  assert.deepEqual(why({ dueKind: 'Insurance', dueDate: '2027-01-10' }), ['Insurance ends in 12 days']);
  assert.deepEqual(why({ dueKind: 'Token tax', dueDate: '2026-12-28' }), ['Token tax was due 1 day ago']);
  assert.deepEqual(why({ dueKind: 'Warranty', dueDate: '2026-12-28' }), []);
  assert.deepEqual(why({ dueKind: 'Insurance', dueDate: '2027-06-01' }), []);
  assert.deepEqual(why({ holder: 'Asadullah', holderLeft: true }), ['Asadullah has left']);
  assert.deepEqual(why({ status: 'Sold', holderLeft: true, dueDate: '2026-01-01' }), []);
});

test('totals count pieces, and leave out what PGT no longer has', () => {
  const list = [
    { id: 1, name: 'Chair', category: 'Furniture', qty: 12, cost: 60000, status: 'In use', repairs: 0 },
    { id: 2, name: 'Generator', category: 'AC, generator & electrical', qty: 1, cost: 300000, status: 'Under repair', repairs: 15000 },
    { id: 3, name: 'Old laptop', category: 'Computers & printers', qty: 1, cost: 80000, status: 'Sold', goneDate: '2026-11-01', repairs: 5000 },
    { id: 4, name: 'Signboard', category: 'Signs', qty: 2, cost: 40000, status: 'In store', repairs: 0 },
  ];
  const t = assetTotals(list);
  assert.deepEqual([t.records, t.items, t.cost, t.repairs], [3, 15, 400000, 15000]);
  assert.deepEqual(t.byStatus.map(s => s.items), [12, 2, 1]);
  assert.deepEqual(t.byCategory.map(c => c.name), ['Furniture', 'AC, generator & electrical', 'Signs']);
  const table = assetTable(list);
  assert.equal(table.rows.length, 4);
  assert.ok(table.rows.every(r => r.length === table.cols.length) && table.total.length === table.cols.length);
  assert.deepEqual([table.total[5], table.total[7], table.total[8]], [15, 400000, 15000]);
  assert.equal(assetNo(7), 'PGT-007');
});

test('history lines say who has it now and who had it before', () => {
  const was = clean({ holder: 'Waqar Sajid', location: 'Sahiwal office', cost: 95000 }).data;
  const change = b => assetChanges(was, cleanAsset({ ...was, ...b }, { today }).data);
  assert.deepEqual(change({}), []);
  assert.deepEqual(change({ holder: 'Hamza Zafar' }), ['Given to Hamza Zafar (before: Waqar Sajid)']);
  assert.deepEqual(change({ holder: '' }), ['Returned by Waqar Sajid']);
  assert.deepEqual(change({ location: 'Karachi office', status: 'Under repair' }), ['Moved to Karachi office (before: Sahiwal office)', 'Under repair (before: In use)']);
  assert.deepEqual(change({ status: 'Sold', goneAmount: 20000 }), ['Sold on 29 Dec 2026 for Rs 20,000']);
  assert.deepEqual(change({ cost: 90000 }), ['Corrected: cost Rs 95,000 → Rs 90,000']);
});

test('a repair needs words and a real, past date', () => {
  assert.match(cleanRepair({ detail: '' }, { today }).error, /what was done/);
  assert.match(cleanRepair({ detail: 'x', date: '2027-01-01' }, { today }).error, /future/);
  assert.deepEqual(cleanRepair({ detail: ' new  battery ', amount: '4,500' }, { today }).data, { detail: 'new battery', amount: 4500, date: today });
});

test('a thing still with someone who left is marked', async () => {
  const db = {
    assetEvent: { findMany: async () => [{ assetId: 1, amount: 700 }, { assetId: 1, amount: 300 }] },
    staff: { findMany: async () => [{ name: 'Asad', status: 'Inactive' }, { name: 'Waqar', status: 'Active' }, { name: 'Bilal', status: 'Inactive' }, { name: 'Bilal', status: 'Active' }] },
    vehicleLoan: { findMany: async () => [] },
    assetInstallment: { findMany: async () => [] },
  };
  const { data, people } = await withDetails(db, [{ id: 1, holder: 'Asad' }, { id: 2, holder: 'Bilal' }, { id: 3, holder: 'Shop boy' }]);
  assert.deepEqual(data.map(a => a.holderLeft), [true, false, false]);
  assert.equal(data[0].repairs, 1000);
  assert.deepEqual(people, ['Waqar', 'Bilal']);
});

test('assets are in the daily backup, and a backup made before them can still be restored', async () => {
  assert.ok(TABLES.indexOf('asset') >= 0 && TABLES.indexOf('asset') < TABLES.indexOf('assetEvent'));
  const made = [];
  const model = t => ({ count: async () => 0, deleteMany: async () => {}, createMany: async ({ data }) => made.push([t, data.length]) });
  const db = new Proxy({}, { get: (_, t) => (t === '$transaction' ? fn => fn(db) : t === '$executeRawUnsafe' ? async () => {} : model(t)) });
  const old = { counts: { client: 1 }, tables: Object.fromEntries(TABLES.filter(t => !t.startsWith('asset')).map(t => [t, t === 'client' ? [{ id: 1 }] : []])) };
  await restoreBackup(db, old, { passwordHash: 'x' });
  assert.deepEqual(made, [['client', 1]]);
});
