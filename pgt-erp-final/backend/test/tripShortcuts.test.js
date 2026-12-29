import test from 'node:test';
import assert from 'node:assert/strict';
import { builtyMessage, tripsWithBuilty, usualJobs } from '../../frontend/src/lib/tripShortcuts.js';

const vendors = [{ name: 'Roadline' }];
const base = { client: 'Alpha', broker: 'Roadline', route: 'KHI-LHE', product: 'Yarn', vtype: 'Flat Bed', province: 'Sindh', freightMode: 'perTon', cRate: 12200, vFreightMode: 'lumpSum', vRate: 0, cFreight: 400000, vFreight: 300000 };

test('usual jobs are the newest different ones for that client only', () => {
  const trips = [{ ...base, id: 1, date: '2026-10-01', cRate: 100 }, { ...base, id: 2, date: '2026-11-01' }, { ...base, id: 3, date: '2026-12-01', route: 'KHI-ISB' }, { ...base, id: 4, date: '2026-12-02', client: 'Beta' }];
  assert.deepEqual(usualJobs(trips, 'Alpha', vendors).map(j => j.trip.id), [3, 2]);
  assert.deepEqual(usualJobs(trips, '', vendors), []);
});

test('a used builty is found, whatever the spaces, zeros or letter case', () => {
  const trips = [{ id: 1, builty: '12688', date: '2026-12-01', client: 'Alpha', vehicle: 'A-1' }, { id: 2, builty: null }, { id: 3, builty: 'ab-7' }];
  assert.equal(tripsWithBuilty(trips, ' 012688').length, 1);
  assert.equal(tripsWithBuilty(trips, 'AB-7').length, 1);
  assert.equal(tripsWithBuilty(trips, '1268').length, 0);
  assert.equal(tripsWithBuilty(trips, '').length, 0);
  assert.equal(tripsWithBuilty(trips, '12688', 1).length, 0);
  assert.equal(builtyMessage('12688', tripsWithBuilty(trips, '12688')), 'Builty 12688 is already used: 2026-12-01, Alpha, A-1');
});
