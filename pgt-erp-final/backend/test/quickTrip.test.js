import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alreadyStored, amountProblem, blankLine, byUse, clientGst, clientJobs, clientsByUse, confirmed, fitWeight, jobOfTrip, knownPlates,
  fullFormDetails, lastDriver, lineTrip, linesLeftBehind, num, plateKey, readList, shortNames, tidyPlate, usualBoxes, usualSpelling, workOut,
} from '../../frontend/src/lib/quickTrip.js';
import { TRIP_WORDS } from '../../frontend/src/lib/tripWords.js';
import { computeTripProfit, tripClientBilled, tripVendorOwed } from '../lib/balances.js';
import { computeGstInvoice } from '../lib/tax.js';

const vendors = [{ name: 'Akbar' }, { name: 'Sialvi' }];
const silage = { client: 'Kissan', broker: 'Akbar', route: 'Kacha Khuh to Sahiwal', product: 'Silage', vtype: '40 Ft Container', province: 'Punjab', freightMode: 'perTon', cRate: 4300, vFreightMode: 'perTon', vRate: 3900, munshiyana: 1000 };
const trips = [
  { ...silage, id: 1, date: '2026-12-01', vehicle: 'JW 4417', weight: 38, cFreight: 163400, vFreight: 148200, driverName: 'Ali', driverPhone: '0300' },
  { ...silage, id: 2, date: '2026-12-10', vehicle: 'JW 4417', weight: 37, cFreight: 159100, vFreight: 144300, builty: '12688' },
  { ...silage, id: 3, date: '2026-12-12', vehicle: 'JW-4417', weight: 39, route: 'kacha khuh  → sahiwal', cFreight: 167700, vFreight: 152100 },
  { ...silage, id: 4, date: '2026-12-11', vehicle: 'AAG-318', weight: 38, route: 'Burewala to Sahiwal', cRate: 3800, cFreight: 144400, vFreight: 140000, broker: 'Sialvi' },
];
const form = more => {
  const [job] = clientJobs(trips, 'Kissan', vendors);
  return { client: 'Kissan', job, uc: job.uc, rc: String(job.rc), uv: job.uv, rv: String(job.rv), m: String(job.m), gst: '0', ded: false, wht: '7', date: '2026-12-29', status: 'Booked', ok: [], rows: [], ...more };
};
const row = (v, w, more = {}) => ({ ...blankLine(1), v, w, ...more });

test('a line comes to exactly what the full form and the server work out', () => {
  const known = knownPlates([], trips);
  const cases = [
    [form(), row('jw4417', '38.05')],
    [form({ rc: '4312.5', rv: '3,900' }), row('jv 5502', '36.85', { x: { haltC: '8,000', haltV: '5000', weighC: '900', weighV: '700', shift: '300' } })],
    [form({ uc: 'lumpSum', rc: '345,000', uv: 'lumpSum', rv: '320000', gst: '16', ded: true, wht: '7', m: '' }), row('TLJ-620', '', { b: '12700', l: 'MERA1', x: { haltC: '10000' } })],
    [form({ uc: 'lumpSum', rc: '118000', gst: '15', wht: '6' }), row('TLJ-621', '30')],
    [form(), row('TLJ-622', '20', { x: { cr: '5000', vr: '4500' } })],
  ];
  for (const [s, r] of cases) {
    const t = lineTrip(s, r, known);
    const w = num(r.w);
    const cRate = num(r.x.cr) || num(s.rc);
    const vRate = num(r.x.vr) || num(s.rv);
    const cFr = s.uc === 'perTon' ? Math.round(w * cRate) : cRate;
    const vFr = s.uv === 'perTon' ? Math.round(w * vRate) : vRate;
    const [ch, vh, wsc, vwsc] = ['haltC', 'haltV', 'weighC', 'weighV'].map(k => num(r.x[k]));
    const tax = computeGstInvoice({ cFreight: cFr, clientHalting: ch, gstPct: s.gst, gstDeduct20: s.ded, isGSTInvoice: s.gst !== '0', whtPct: Number(s.wht) });
    assert.deepEqual([t.cFreight, t.vFreight, t.profit], [cFr, vFr, computeTripProfit({ cFr, vFr, ch, vh, wsc, vwsc, mu: num(s.m) })]);
    assert.deepEqual([t.gstAmount, t.incomeTax, t.gstDeduction, t.invoiceTotal, t.totalInvoice], [tax.gstAmount, tax.incomeTax, tax.gstDeduction, tax.invoiceTotal, tax.totalInvoice]);
    assert.deepEqual([t.cRate, t.vRate, t.haltingCharges, t.localShift], [s.uc === 'perTon' ? cRate : 0, s.uv === 'perTon' ? vRate : 0, ch, num(r.x.shift)]);
  }
  assert.equal(lineTrip(form(), row('jw4417', '38.05'), known).cFreight, 163615);
});

test('the totals beside Save are the amounts the client and the vendor ledgers will show', () => {
  const s = form({ gst: '16', ded: true, rows: [{ ...row('TLJ-1', '38'), id: 1 }, { ...row('TLJ-2', '39', { x: { haltC: '5000', weighC: '900', haltV: '3000', weighV: '600' } }), id: 2 }, { ...row('', ''), id: 3 }] });
  const { ready, waiting, total } = workOut(s, trips, new Map());
  assert.deepEqual([ready.length, waiting], [2, 0]);
  assert.equal(total.client, ready.reduce((n, l) => n + tripClientBilled(l.trip), 0));
  assert.equal(total.vendor, ready.reduce((n, l) => n + tripVendorOwed(l.trip), 0));
  assert.equal(total.freight + total.gst - total.wht - total.cut, total.client);
  assert.deepEqual([total.weight, total.loss], [77, false]);
});

test('a client’s jobs: newest first, one for each job, with the last amounts', () => {
  const jobs = clientJobs(trips, 'Kissan', vendors);
  assert.deepEqual(jobs.map(j => [j.id, j.only, j.steady]), [[3, false, true], [4, false, false]]); // two spellings of a route are one job
  assert.deepEqual([jobs[0].rc, jobs[0].rv, jobs[0].m, jobs[0].uc, jobs[0].weight], [4300, 3900, 1000, 'perTon', 38]);
  assert.equal(jobs[0].route, 'Kacha Khuh to Sahiwal'); // the usual spelling
  assert.equal(clientJobs(trips.slice(0, 3), 'Kissan', vendors)[0].only, true);
  assert.equal(clientJobs(trips, 'Kissan', [{ name: 'Sialvi' }])[0].broker, ''); // a removed vendor is not offered
  assert.deepEqual(clientJobs(trips, 'Nobody', vendors), []);
  // A trip saved without its amounts does not hide the ones before it.
  const later = clientJobs([...trips, { ...silage, id: 9, date: '2026-12-20', vehicle: 'X-1', weight: null, cRate: 0, vRate: 0 }], 'Kissan', vendors)[0];
  assert.deepEqual([later.id, later.rc, later.rv, later.steady], [9, 4300, 3900, true]);
  // Copy, and "same as the last trip", take the amounts of that very trip.
  const old = jobOfTrip({ ...trips[0], cRate: 4000 }, trips, vendors);
  assert.deepEqual([old.rc, old.steady], [4000, false]);
  assert.equal(jobOfTrip(trips[1], trips, vendors).steady, true);
});

test('one vehicle never gets two names', () => {
  const known = knownPlates([{ reg: 'TLJ-620' }], trips);
  assert.equal(tidyPlate('jw-4417', known), 'JW 4417'); // written this way on more trips
  assert.deepEqual(['tlj620', 'jv 5502', ' les-16-1234 ', 'JW-4417/45', ''].map(v => tidyPlate(v, known)), ['TLJ-620', 'JV-5502', 'LES-16-1234', 'JW-4417/45', '']);
  assert.equal(plateKey('jw ۴۴۱۷'), 'JW4417');
  assert.deepEqual(lastDriver(trips, 'jw4417'), { name: 'Ali', phone: '0300' });
  assert.equal(lastDriver(trips, 'XX-1'), null);
});

test('mistakes are caught before saving, and one press answers them', () => {
  const look = (r, before = [], more = {}) => { const s = form({ rows: [...before, r], ...more }); return workOut(s, trips, knownPlates([], trips)).lines.at(-1); };
  assert.deepEqual(look(row('TLJ-1', '3805')).problem, { code: 'heavy', fit: 38.05 });
  assert.deepEqual(look(row('TLJ-1', '3.8')).problem, { code: 'light', fit: 38 });
  assert.equal(look(row('TLJ-1', '3805', { ok: ['weight'] })).ready, true);
  assert.equal(look(row('tlj1', '38'), [{ ...row('TLJ-1', '38'), id: 9 }]).problem.code, 'twice');
  assert.equal(look(row('jw4417', '38'), [], { date: '2026-12-12' }).problem.code, 'saved'); // the same client on the same day
  assert.equal(look(row('jw4417', '38')).problem, null);
  assert.equal(look(row('TLJ-1', '38', { b: '012688' })).problem.code, 'builty');
  assert.equal(look(row('TLJ-1', '38', { b: '7' }), [{ ...row('TLJ-2', '38', { b: '7' }), id: 9 }]).problem.code, 'builtyTwice');
  assert.deepEqual(look(row('4417', '38')).problem, { code: 'plate', fits: ['JW 4417'] }); // only the digits
  assert.deepEqual([look(row('TLJ', '38')).problem.code, look(row('9', '38', { ok: ['plate'] })).ready], ['plate', true]);
  assert.deepEqual([look(row('TLJ-1', '')).ready, look(row('TLJ-1', '')).needsWeight, look(row('TLJ-1', '', { ok: ['noWeight'] })).ready], [false, true, true]);
  assert.equal(look(row('TLJ-1', ''), [], { uc: 'lumpSum', uv: 'lumpSum', rc: '9', rv: '8' }).ready, true); // a lump sum needs no weight
  assert.equal(look(row('TLJ-1', '38'), [], { rv: '' }).ready, false);
  assert.deepEqual([look(row('TLJ-1', '38'), [], { rv: '', ok: ['noV'] }).ready, look(row('TLJ-1', '38'), [], { rc: '', ok: ['noV'] }).ready], [true, false]); // "Not known yet"
  assert.deepEqual([confirmed(row('', '', { ok: ['twice'] })), confirmed(row('', '', { ok: ['builty'] })), confirmed(row('', '', { ok: ['weight'] }))], [{ confirmDuplicate: true }, { confirmBuilty: true }, {}]);
  assert.deepEqual([fitWeight(38050, 0), fitWeight(5, 0), fitWeight(380, 38)], [38.05, 50, 38]);
});

test('an amount far from the last one is questioned, a new price is not', () => {
  assert.deepEqual(amountProblem(form({ rc: '430' }), 'c'), { low: true, usual: 4300 });
  assert.deepEqual(amountProblem(form({ rv: '39,000' }), 'v'), { low: false, usual: 3900 });
  assert.equal(amountProblem(form({ rc: '5200' }), 'c'), null);
  assert.equal(amountProblem(form({ rc: '430', ok: ['rc'] }), 'c'), null);
  assert.equal(amountProblem(form({ uc: 'lumpSum', rc: '160000' }), 'c'), null); // per ton before, a lump sum now
});

test('a trip whose answer was lost is found again and not saved two times', () => {
  const t = lineTrip(form(), row('TLJ-9', '38'), new Map());
  const stored = { id: 21, vehicle: 'TLJ-9', cFreight: t.cFreight, vFreight: t.vFreight, weight: 38 };
  assert.equal(alreadyStored([stored], t, 20).id, 21);
  assert.equal(alreadyStored([stored], t, 21), null); // saved before this one was sent
  assert.equal(alreadyStored([{ ...stored, weight: 39 }], t, 20), null);
});

test('a pasted WhatsApp message or Excel cells become lines', () => {
  assert.deepEqual(readList('1. JW-4417 38.05\n2) TLJ 620 - 39.1 ton\n[28/12, 10:15] Akram: AAG318=36,850\n28-Dec-2026\tNLA-274\tSilage\t38.6\nTKG-908\n37.95\nTotal 5 ton 190'), [
    { v: 'JW-4417', w: '38.05' }, { v: 'TLJ-620', w: '39.1' }, { v: 'AAG-318', w: '36850' }, { v: 'NLA-274', w: '38.6' }, { v: 'TKG-908', w: '37.95' }]);
  assert.deepEqual(readList('Vehicle\tWeight\nplease send today'), []);
});

test('what is offered first', () => {
  const clients = [{ name: 'Alpha' }, { name: 'Kissan' }, { name: 'Nestle, Kabirwala' }, { name: 'Nestle, Sheikhupura' }];
  assert.equal(clientsByUse(clients, trips, '2026-12-29')[0].name, 'Kissan');
  assert.deepEqual([...shortNames([...clients, { name: 'Rafhan, Faisalabad' }]).values()], ['Alpha', 'Kissan', 'Nestle, Kabirwala', 'Nestle, Sheikhupura', 'Rafhan']);
  assert.deepEqual(byUse(trips, 'route', ['Lahore to Multan', 'burewala → sahiwal']), ['Kacha Khuh to Sahiwal', 'Burewala to Sahiwal', 'Lahore to Multan']);
  assert.equal(usualSpelling(' kacha khuh to sahiwal ', ['Kacha Khuh to Sahiwal']), 'Kacha Khuh to Sahiwal');
  assert.deepEqual(usualBoxes(trips, 'Kissan'), { builty: false, bl: false, driver: false });
  assert.deepEqual(usualBoxes(trips.slice(0, 2), 'Kissan'), { builty: true, bl: false, driver: true });
  assert.deepEqual([clientGst({ isGSTClient: true, gstPct: '15', gstDeduct20: true }), clientGst({ gstDeduct20: true })], [{ gst: '15', ded: true }, { gst: '0', ded: false }]);
});

test('every word of the form is there in English and in Urdu', () => {
  const kind = o => Object.entries(o).map(([k, v]) => `${k}:${typeof v}`).sort();
  assert.deepEqual(kind(TRIP_WORDS.ur), kind(TRIP_WORDS.en));
  for (const [k, v] of Object.entries(TRIP_WORDS.ur)) if (k !== 'other' && typeof v === 'string') assert.match(v, /[\u0600-\u06FF]/, k);
});

test('Full form takes the job, the amounts and the first unsaved vehicle, munshiyana included', () => {
  const known = knownPlates([], trips);
  const s = form({ rows: [row('jw4417', '38.05', { b: '12700', x: { haltC: '5000', haltV: '4000', driver: 'Ali', phone: '0300' } }), { ...row('TLJ-620', '37'), id: 2 }] });
  const d = fullFormDetails(s, known);
  const t = lineTrip(s, s.rows[0], known);
  assert.equal(d.munshiyana, String(t.munshiyana));
  assert.ok(Number(d.munshiyana) > 0);
  assert.equal(d.weight, '38.05');
  assert.equal(d.vehicle, t.vehicle);
  assert.equal(d.builty, '12700');
  assert.equal(d.cFreight, String(t.cFreight));
  assert.equal(d.vFreight, String(t.vFreight));
  assert.equal(d.clientHalting, '5000');
  assert.equal(d.vendorHalting, '4000');
  assert.equal(d.driverName, 'Ali');
  assert.equal(d.profit, String(t.profit));
  assert.equal(d.fromEasyForm, true);
  assert.equal(linesLeftBehind(s), 1);
  // The full form works the profit out again from these boxes and must come to the same amount.
  const again = computeTripProfit({ cFr: +d.cFreight, wsc: +d.weightStationCharges, ch: +d.clientHalting, vFr: +d.vFreight, mu: +d.munshiyana, vh: +d.vendorHalting, vwsc: +d.vendorWeightStation });
  assert.equal(String(again), d.profit);
});

test('Full form skips a vehicle that is already saved and keeps lump sums, GST and the chosen tax rate', () => {
  const known = knownPlates([], trips);
  const s = form({ uc: 'lumpSum', rc: '345,000', uv: 'lumpSum', rv: '320000', m: '2,000', gst: '16', ded: true, wht: '6', whtPicked: true,
    rows: [{ ...row('JW-1', '38'), sent: 1 }, { ...row('TLJ-620', ''), id: 2 }] });
  const d = fullFormDetails(s, known);
  assert.equal(d.vehicle, lineTrip(s, s.rows[1], known).vehicle);
  assert.equal(d.cFreight, '345000');
  assert.equal(d.vFreight, '320000');
  assert.equal(d.cRate, '');
  assert.equal(d.munshiyana, '2000');
  assert.equal(d.isGSTInvoice, true);
  assert.equal(d.gstPct, '16');
  assert.equal(d.whtPct, '6');
  assert.equal(d.whtPicked, true);
  assert.equal(linesLeftBehind(s), 0);
});

test('Full form with no vehicle written still carries the rates and munshiyana', () => {
  const d = fullFormDetails(form({ rows: [row('', '')] }), new Map());
  assert.equal(d.vehicle, '');
  assert.equal(d.weight, '');
  assert.equal(d.cFreight, '');
  assert.ok(Number(d.cRate) > 0);
  assert.ok(Number(d.munshiyana) > 0);
  assert.equal(fullFormDetails({ ...form(), job: null }, new Map()), null);
});

test('the words for vehicles left behind exist in English and Urdu', () => {
  for (const lang of ['en', 'ur']) {
    assert.match(TRIP_WORDS[lang].fullFirst(1), /1|New Trip|نئی ٹرپ/);
    assert.ok(TRIP_WORDS[lang].fullFirst(3).includes('3'));
  }
});
