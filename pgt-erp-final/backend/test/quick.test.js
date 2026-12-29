import '../server.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fifoOpen } from '../lib/agent/shape.js';
import { parseIntent, presetRange } from '../lib/agent/intent.js';
import { allowedTopics, periodLabel, quickReport } from '../lib/agent/quick.js';

const today = '2026-12-23';
const ask = q => { const i = parseIntent(q, { today, fallback: presetRange('today', today) }); return [i.topic, i.from, i.to]; };

test('questions are understood in Urdu, Roman Urdu and English', () => {
  assert.deepEqual(ask('آج کتنا خرچہ ہوا؟'), ['expenses', today, today]);
  assert.deepEqual(ask('پچھلے سات دن میں کتنے ٹرپ ہوئے'), ['trips', '2026-12-17', today]);
  assert.deepEqual(ask('پندرہ دن کی وصولی'), ['received', '2026-12-09', today]);
  assert.deepEqual(ask('ایک سال کا منافع'), ['profit', '2025-12-24', today]);
  assert.deepEqual(ask('is mahine kitna kharcha hua'), ['expenses', '2026-12-01', today]);
  assert.deepEqual(ask('How much did we pay last month?'), ['paid', '2026-11-01', '2026-11-30']);
  assert.deepEqual(ask('may I see trips today'), ['trips', today, today]);
  assert.equal(ask('What is the weather')[0], null);
  assert.equal(ask('PGT کے اثاثے دکھائیں')[0], 'assets');
  assert.equal(ask('what assets do we have')[0], 'assets');
  assert.equal(ask('آج کتنی گاڑیاں گئیں')[0], 'trips'); // hired vehicles are trips, not assets
});

test('a login sees only the reports its role allows', async () => {
  assert.deepEqual(allowedTopics('Data Entry'), ['overview', 'trips', 'assets']);
  assert.ok(!allowedTopics('Report Viewer').includes('profit'));
  assert.ok(allowedTopics('Super Admin').includes('profit'));
  const noDb = new Proxy({}, { get() { throw new Error('database touched'); } });
  assert.equal((await quickReport(noDb, { topic: 'expenses', from: today, to: today, role: 'Data Entry', today })).error, 'forbidden');
});

test('periods read naturally', () => {
  assert.equal(periodLabel({ preset: 'custom', from: '2026-10-01', to: '2026-10-31' }, 'ur'), 'اکتوبر 2026');
  assert.equal(periodLabel({ preset: 'custom', from: '2026-10-05', to: '2026-10-05' }, 'en'), '5 October 2026');
});

test('an opening credit reduces the oldest bills', () => {
  const open = fifoOpen({ openingBalance: -20000, invoices: [{ date: '2026-01-01', amount: 80000, ref: 'a' }] });
  assert.equal(open[0].amount, 60000);
});
