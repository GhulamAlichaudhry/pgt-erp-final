// The easy trip form (pages/NewTrip.jsx): what it fills in, works out and checks. There is no screen code here.
// Every amount comes from the same rules as the full form: lib/balances.js and lib/tax.js.
import { computeTripProfit, tripClientBilled, tripVendorOwed } from './balances.js';
import { computeGstInvoice } from './tax.js';
import { builtyKey, repeatDetails, tripsWithBuilty } from './tripShortcuts.js';

/** Digits typed on an Urdu keyboard, as ordinary digits. */
const latin = v => String(v ?? '')
  .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .replace(/٫/g, '.').replace(/[٬،]/g, ',');

/** "3,900" is 3900. Nothing, a word or a minus amount is 0. */
export const num = v => Math.max(0, parseFloat(latin(v).replace(/,/g, '')) || 0);

const newestFirst = trips => [...trips].sort((a, b) => String(b.date).localeCompare(String(a.date)) || Number(b.id) - Number(a.id));
/** The value written most often. */
const mostUsed = list => { const n = new Map(); for (const v of list) n.set(v, (n.get(v) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };
const middle = list => { const s = list.filter(n => n > 0).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ── Vehicle numbers ─────────────────────────────────────────────

/** "jw 4417", "JW4417" and "JW-4417" are one vehicle. */
export const plateKey = v => latin(v).toUpperCase().replace(/[^A-Z0-9]/g, '') || latin(v).trim();

/** How each vehicle number is already written in the app. Where there are two ways, the one on more trips. */
export function knownPlates(vehicles = [], trips = []) {
  const used = new Map();
  for (const t of trips) if (t.vehicle) used.set(t.vehicle, (used.get(t.vehicle) || 0) + 1);
  for (const v of vehicles) if (v.reg && !used.has(v.reg)) used.set(v.reg, 0);
  const best = new Map();
  for (const [reg, n] of used) if (!(best.get(plateKey(reg))?.n >= n)) best.set(plateKey(reg), { reg, n });
  return best;
}

/** The number as it is already written in the app, or in one tidy form, so that a vehicle never gets two names. */
export function tidyPlate(v, known) {
  const key = plateKey(v);
  if (!key) return '';
  if (known?.has(key)) return known.get(key).reg;
  const p = /^([A-Z]{1,4})(\d{1,4})$/.exec(key);
  return p ? `${p[1]}-${p[2]}` : latin(v).trim().toUpperCase().replace(/\s+/g, ' ');
}

/** The driver written on this vehicle's latest trip. */
export function lastDriver(trips, vehicle) {
  const key = plateKey(vehicle);
  const t = key ? newestFirst(trips.filter(x => x.driverName && plateKey(x.vehicle) === key))[0] : null;
  return t ? { name: t.driverName, phone: t.driverPhone || '' } : null;
}

// ── What to offer ───────────────────────────────────────────────

/** Every client, the ones with the most trips in the last 90 days first. */
export function clientsByUse(clients, trips, today) {
  const from = addDays(today, -90);
  const points = new Map();
  for (const t of trips) points.set(t.client, (points.get(t.client) || 0) + (t.date >= from ? 10000 : 1));
  return [...clients].sort((a, b) => (points.get(b.name) || 0) - (points.get(a.name) || 0) || a.name.localeCompare(b.name));
}

/** The name before the comma, unless two clients would then look the same. */
export function shortNames(clients) {
  const short = c => c.name.split(',')[0].trim() || c.name;
  const seen = new Map();
  for (const c of clients) seen.set(short(c), (seen.get(short(c)) || 0) + 1);
  return new Map(clients.map(c => [c.name, seen.get(short(c)) > 1 ? c.name : short(c)]));
}

/** Values already used on trips, the most used first, then the rest of the list. Two spellings of one word count once. */
export function byUse(trips, field, more = []) {
  const found = new Map();
  for (const t of trips) {
    const v = String(t[field] || '').trim();
    if (v) found.set(sameWords(v), [...(found.get(sameWords(v)) || []), v]);
  }
  const used = [...found.values()].sort((a, b) => b.length - a.length).map(mostUsed);
  return [...used, ...more.filter(v => v && !found.has(sameWords(v)))];
}

/** "Kacha Khuh → Sahiwal" and "kacha khuh to  sahiwal" are the same words. */
export const sameWords = v => String(v || '').toLowerCase().replace(/→|->|–|—|-|\bto\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The spelling already in the list, if there is one. */
export const usualSpelling = (v, list) => list.find(x => sameWords(x) === sameWords(v)) || String(v || '').trim().replace(/\s+/g, ' ');

const amountsOf = t => ({
  uc: t.freightMode === 'perTon' ? 'perTon' : 'lumpSum', rc: Number(t.freightMode === 'perTon' ? t.cRate : t.cFreight) || 0,
  uv: t.vFreightMode === 'perTon' ? 'perTon' : 'lumpSum', rv: Number(t.vFreightMode === 'perTon' ? t.vRate : t.vFreight) || 0,
});

const jobKey = t => [t.route, t.product, t.broker, t.vtype].map(sameWords).join('|');

/** One job, from its trips (newest first): the details of the first one, and the amounts of the first one that had them. */
function describe(list, vendors) {
  const t = list[0];
  const d = repeatDetails(t);
  const priced = list.filter(x => { const a = amountsOf(x); return a.rc > 0 && a.rv > 0; });
  const was = amountsOf(priced[0] || t);
  return {
    id: t.id, date: t.date, key: jobKey(t), route: mostUsed(list.map(x => x.route)), product: d.product, vtype: d.vtype, province: d.province,
    broker: vendors.some(v => v.name === d.broker) ? d.broker : '',
    ...was, was, m: Number(t.munshiyana) || 0,
    // The last two trips had the same amounts, so there is nothing to look at again.
    steady: priced.length > 1 && JSON.stringify(was) === JSON.stringify(amountsOf(priced[1])),
    weight: middle(list.slice(0, 10).map(x => Number(x.weight) || 0)),
    gst: t.isGSTInvoice ? String(t.gstPct || '16') : '',
  };
}

/** The different jobs of one client, newest first. `only` marks the job that the client's last ten trips all had. */
export function clientJobs(trips, client, vendors, limit = 6) {
  if (!client) return [];
  const mine = newestFirst(trips.filter(t => t.client === client && t.route));
  const groups = new Map();
  for (const t of mine) { const k = jobKey(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  const only = new Set(mine.slice(0, 10).map(jobKey)).size === 1;
  return [...groups.values()].slice(0, limit).map((list, i) => ({ ...describe(list, vendors), only: only && i === 0 }));
}

/** The job of one trip with that trip's own amounts: "Same as the last trip", and Copy in the Log Book. */
export function jobOfTrip(trip, trips, vendors) {
  const others = newestFirst(trips.filter(t => t.client === trip.client && t.id !== trip.id && jobKey(t) === jobKey(trip)));
  return describe([trip, ...others], vendors);
}

/** Papers and driver boxes that at least half of the client's last ten trips had. They show without pressing More. */
export function usualBoxes(trips, client) {
  const last = newestFirst(trips.filter(t => t.client === client)).slice(0, 10);
  const half = k => last.length > 0 && last.filter(t => String(t[k] || '').trim()).length * 2 >= last.length;
  return { builty: half('builty'), bl: half('bl'), driver: half('driverName') };
}

/** GST as set on the client, the same as in the full form. */
export const clientGst = client => ({ gst: client?.isGSTClient ? String(client.gstPct || '16') : '0', ded: !!(client?.isGSTClient && client.gstDeduct20) });

// ── One line of the list ────────────────────────────────────────

/** Client side, vendor side, weigh station and so on, written under More. */
export const blankLine = id => ({ id, v: '', w: '', b: '', l: '', x: {}, ok: [], err: '', sent: 0 });
export const isWritten = r => !!(String(r.v).trim() || String(r.w).trim() || r.b || r.l || Object.values(r.x).some(Boolean));

/** What one vehicle comes to, worked out exactly as the full form and the server do it. */
export function lineTrip(s, r, known) {
  const x = r.x || {};
  const w = num(r.w);
  const cr = num(x.cr) || num(s.rc);
  const vr = num(x.vr) || num(s.rv);
  const perTon = s.uc === 'perTon';
  const vPerTon = s.uv === 'perTon';
  const whole = v => Math.round(num(v));
  const isGSTInvoice = s.gst !== '0';
  const t = {
    date: s.date, client: s.client, broker: s.job.broker, vehicle: tidyPlate(r.v, known),
    vtype: s.job.vtype, product: s.job.product, route: s.job.route, province: s.job.province || 'Punjab',
    builty: latin(r.b).trim(), bl: String(r.l || '').trim(), weight: w || null,
    freightMode: s.uc, cRate: perTon ? cr : 0, cFreight: Math.round(perTon ? w * cr : cr),
    vFreightMode: s.uv, vRate: vPerTon ? vr : 0, vFreight: Math.round(vPerTon ? w * vr : vr),
    munshiyana: whole(s.m), localShift: whole(x.shift),
    clientHalting: whole(x.haltC), vendorHalting: whole(x.haltV), haltingCharges: whole(x.haltC),
    weightStationCharges: whole(x.weighC), vendorWeightStation: whole(x.weighV),
    driverId: x.driverId || null, driverName: String(x.driver || '').trim() || null, driverPhone: String(x.phone || '').trim() || null,
    isGSTInvoice, gstPct: isGSTInvoice ? s.gst : '16', gstDeduct20: isGSTInvoice && !!s.ded, whtPct: Number(s.wht),
    status: s.status,
  };
  Object.assign(t, computeGstInvoice(t));
  t.profit = computeTripProfit({ cFr: t.cFreight, wsc: t.weightStationCharges, ch: t.clientHalting, vFr: t.vFreight, mu: t.munshiyana, vh: t.vendorHalting, vwsc: t.vendorWeightStation });
  return t;
}

/**
 * What the full form starts with when Full form is pressed: the job, the amounts, GST and tax,
 * and the first vehicle that is written but not saved yet. Munshiyana and the weight go across too,
 * so nothing written here is lost and the profit stays the same. Null before a job is chosen.
 */
export function fullFormDetails(s, known) {
  if (!s.job) return null;
  const r = s.rows.find(x => isWritten(x) && !x.sent) || blankLine(0);
  const t = lineTrip(s, r, known);
  const text = v => (v ? String(v) : '');
  const zero = v => String(v || 0);
  return {
    client: s.client, broker: t.broker, route: t.route, product: t.product, vtype: t.vtype, province: t.province, date: t.date, status: t.status,
    vehicle: String(r.v).trim() ? t.vehicle : '', builty: t.builty, bl: t.bl, weight: text(t.weight),
    freightMode: s.uc, cRate: s.uc === 'perTon' ? text(t.cRate) : '', cFreight: text(t.cFreight),
    vFreightMode: s.uv, vRate: s.uv === 'perTon' ? text(t.vRate) : '', vFreight: text(t.vFreight),
    munshiyana: zero(t.munshiyana), localShift: zero(t.localShift),
    clientHalting: zero(t.clientHalting), vendorHalting: zero(t.vendorHalting), haltingCharges: zero(t.haltingCharges),
    weightStationCharges: zero(t.weightStationCharges), vendorWeightStation: zero(t.vendorWeightStation),
    driverId: t.driverId || '', driverName: t.driverName || '', driverPhone: t.driverPhone || '',
    isGSTInvoice: t.isGSTInvoice, gstPct: t.gstPct, gstDeduct20: t.gstDeduct20, whtPct: String(s.wht), whtPicked: !!s.whtPicked,
    gstAmount: t.gstAmount, gstDeduction: t.gstDeduction, totalInvoice: t.totalInvoice, incomeTax: t.incomeTax, invoiceTotal: t.invoiceTotal,
    profit: String(t.profit),
    fromEasyForm: true,
  };
}

/** How many written lines stay behind in New Trip when Full form takes the first one. */
export const linesLeftBehind = s => Math.max(0, s.rows.filter(x => isWritten(x) && !x.sent).length - 1);

/** A weight that fits, when a digit or the point is in the wrong place: 3805 and 38050 become 38.05. */
export function fitWeight(w, usual) {
  const low = usual ? usual * 0.6 : 10;
  const high = usual ? usual * 1.5 : 60;
  const fits = [w / 10, w / 100, w / 1000, w * 10].map(n => Math.round(n * 1000) / 1000).filter(n => n >= low && n <= high);
  return fits.sort((a, b) => Math.abs(a - (usual || 35)) - Math.abs(b - (usual || 35)))[0] || 0;
}

/**
 * The first thing on a line that looks wrong, or null. Pressing "It is correct" puts its code in `r.ok`.
 * @param before the lines above this one
 */
export function lineProblem(s, r, before, trips, known) {
  const fine = code => r.ok.includes(code);
  const key = String(r.v).trim() ? plateKey(r.v) : '';
  const w = num(r.w);
  if (r.err && !fine('server')) return { code: 'server', text: r.err, sure: r.errSure };
  if (key && !(/[A-Z]/.test(key) && /\d/.test(key)) && !known?.has(key) && !fine('plate')) {
    // Only the digits were written, or only the letters: offer the vehicles that fit.
    const fits = [...(known || [])].filter(([k]) => k.replace(/^[A-Z]+/, '') === key).sort((a, b) => b[1].n - a[1].n).slice(0, 3).map(([, p]) => p.reg);
    return { code: 'plate', fits };
  }
  if (key && !fine('twice') && before.some(o => String(o.v).trim() && plateKey(o.v) === key)) return { code: 'twice' };
  if (key && !fine('saved')) {
    const t = trips.find(o => o.date === s.date && o.client === s.client && plateKey(o.vehicle) === key);
    if (t) return { code: 'saved', trip: t };
  }
  if (w && !fine('weight')) {
    const usual = s.job?.weight || 0;
    if (w > (usual ? usual * 1.6 : 70)) return { code: 'heavy', fit: fitWeight(w, usual) };
    if (usual ? w < usual * 0.4 : w < 1) return { code: 'light', fit: fitWeight(w, usual) };
  }
  const builty = builtyKey(latin(r.b));
  if (builty && builty !== '0' && !fine('builty')) {
    if (before.some(o => builtyKey(latin(o.b)) === builty)) return { code: 'builtyTwice' };
    const used = tripsWithBuilty(trips, latin(r.b));
    if (used.length) return { code: 'builty', trip: used[0] };
  }
  return null;
}

/** Which answers go to the server with the trip, so that it does not ask the same question again. */
export const confirmed = r => ({
  ...(r.ok.some(c => ['twice', 'saved', 'server'].includes(c)) ? { confirmDuplicate: true } : {}),
  ...(r.ok.includes('builty') ? { confirmBuilty: true } : {}),
});

/** An amount very far from this job's last one, most often a missing or extra zero. */
export function amountProblem(s, side) {
  const was = s.job?.was;
  const unit = side === 'c' ? 'uc' : 'uv';
  const field = side === 'c' ? 'rc' : 'rv';
  const now = num(s[field]);
  const usual = was && was[unit] === s[unit] ? was[field] : 0;
  if (!now || !usual || s.ok.includes(field) || (now >= usual / 2 && now <= usual * 2)) return null;
  return { low: now < usual, usual };
}

/** The whole list worked out: every written line, what is ready to save, and the totals of the ready ones. */
export function workOut(s, trips, known) {
  if (!s.client || !s.job) return { lines: [], ready: [], waiting: 0, total: null };
  const perTon = s.uc === 'perTon' || s.uv === 'perTon';
  // An amount may be missing only after "Not known yet" was pressed for it.
  const priced = r => ((num(r.x.cr) || num(s.rc)) > 0 || s.ok.includes('noC')) && ((num(r.x.vr) || num(s.rv)) > 0 || s.ok.includes('noV'));
  const lines = s.rows.map((r, i) => {
    const plate = !!String(r.v).trim();
    const problem = lineProblem(s, r, s.rows.slice(0, i), trips, known);
    const needsWeight = plate && perTon && !num(r.w) && !r.ok.includes('noWeight');
    return { id: r.id, row: r, written: isWritten(r), problem, needsWeight, trip: lineTrip(s, r, known), ready: plate && !problem && !needsWeight && priced(r) };
  });
  const ready = lines.filter(l => l.ready);
  const sum = f => ready.reduce((n, l) => n + (f(l.trip) || 0), 0);
  return {
    lines, ready, waiting: lines.filter(l => l.written && !l.ready).length,
    total: {
      weight: Math.round(sum(t => t.weight) * 1000) / 1000, freight: sum(t => t.cFreight + t.clientHalting + t.weightStationCharges),
      gst: sum(t => t.gstAmount), wht: sum(t => t.incomeTax), cut: sum(t => t.gstDeduction),
      client: sum(tripClientBilled), vendor: sum(tripVendorOwed), profit: sum(t => t.profit),
      base: sum(t => t.cFreight), loss: ready.some(l => l.trip.profit < 0 && l.trip.cFreight > 0),
    },
  };
}

/** A line that was sent when the internet stopped: the trip the server may already have saved for it. */
export function alreadyStored(found, t, afterId) {
  return found.find(o => Number(o.id) > afterId && plateKey(o.vehicle) === plateKey(t.vehicle) && Number(o.cFreight) === t.cFreight
    && Number(o.vFreight) === t.vFreight && (Number(o.weight) || 0) === (t.weight || 0)) || null;
}

// ── A pasted list ───────────────────────────────────────────────

const NOT_A_PLATE = /^(TON|TONS|MT|KG|KGS|WT|WGT|RS|PKR|NO|NOS|SR|DT|DATE|TIME|AM|PM|FT|FEET|QTY|BL|GST|JAN|FEB|MAR|APR|MAY|JUN|JUNE|JULY|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)$/;

/** Vehicle numbers and weights out of a WhatsApp message or Excel cells, one vehicle on a line. */
export function readList(text) {
  const rows = [];
  for (const raw of latin(text).split(/\r?\n/)) {
    const line = raw.replace(/^\s*\d{1,3}\s*[.)]\s+/, '');
    const plate = [...line.matchAll(/(^|[^A-Za-z0-9])([A-Za-z]{1,4})[ \-_./]{0,3}(\d{2}[-/]\d{3,4}|\d{2,5})(?!\d)/g)].find(m => !NOT_A_PLATE.test(m[2].toUpperCase()));
    const numbers = s => (s.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) || []).map(n => n.replace(/,/g, '')).filter(n => Number(n) > 0);
    if (!plate) {
      // The weight may be written on the line below the vehicle.
      const last = rows[rows.length - 1];
      const n = numbers(line);
      if (last && !last.w && n.length === 1 && !/[A-Za-z]{4}/.test(line)) last.w = n[0];
      continue;
    }
    const after = numbers(line.slice(plate.index + plate[0].length));
    const ahead = numbers(line.slice(0, plate.index)).filter(n => n.includes('.'));
    rows.push({ v: tidyPlate(plate[0].slice(plate[1].length)), w: after[0] || ahead[ahead.length - 1] || '' });
  }
  return rows;
}
