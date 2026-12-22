import { tripClientBilled } from './balances.js';

// Ops insight helpers — margin alerts, anomaly guards, credit heat, scorecards.

export const MARGIN_WARN_PCT = 8;

/** Margin % for a trip (profit / client freight). */
export function tripMarginPct(t) {
  const rev = Number(t?.cFreight) || 0;
  if (rev <= 0) return 0;
  return ((Number(t?.profit) || 0) / rev) * 100;
}

/** True when trip profit is negative or margin below threshold. */
export function isLowMarginTrip(t, pct = MARGIN_WARN_PCT) {
  const rev = Number(t?.cFreight) || 0;
  const profit = Number(t?.profit) || 0;
  if (rev <= 0) return profit < 0;
  return profit < 0 || (profit / rev) * 100 < pct;
}

/**
 * Soft anomaly checks for trip save.
 * Returns { warnings: string[], blockers: string[] }.
 * blockers = likely duplicates (same client+vehicle+date+similar freight).
 */
export function findTripAnomalies(draft, trips = [], excludeId = null) {
  const warnings = [];
  const blockers = [];
  if (!draft) return { warnings, blockers };

  const cFr = Number(draft.cFreight) || 0;
  const vFr = Number(draft.vFreight) || 0;
  const profit = Number(draft.profit);
  const hasProfit = Number.isFinite(profit)
    ? profit
    : cFr + (Number(draft.weightStationCharges) || 0) + (Number(draft.clientHalting) || 0)
      - vFr + (Number(draft.munshiyana) || 0) - (Number(draft.vendorHalting) || 0)
      - (Number(draft.vendorWeightStation) || 0);

  if (cFr > 0 && vFr > cFr) {
    warnings.push(`Vendor freight (${vFr.toLocaleString()}) exceeds client freight (${cFr.toLocaleString()})`);
  }
  if (cFr > 0 && (hasProfit / cFr) * 100 < MARGIN_WARN_PCT) {
    warnings.push(`Low projected margin ${((hasProfit / cFr) * 100).toFixed(1)}% (below ${MARGIN_WARN_PCT}%)`);
  }
  if (hasProfit < 0) {
    warnings.push(`Projected profit is negative (${hasProfit.toLocaleString()})`);
  }

  const date = (draft.date || '').slice(0, 10);
  const client = (draft.client || '').trim().toLowerCase();
  const vehicle = (draft.vehicle || '').trim().toLowerCase();
  if (date && client && vehicle) {
    const dupes = (trips || []).filter(t => {
      if (excludeId != null && String(t.id) === String(excludeId)) return false;
      if ((t.date || '').slice(0, 10) !== date) return false;
      if ((t.client || '').trim().toLowerCase() !== client) return false;
      if ((t.vehicle || '').trim().toLowerCase() !== vehicle) return false;
      const otherFr = Number(t.cFreight) || 0;
      if (cFr > 0 && otherFr > 0) {
        const diff = Math.abs(otherFr - cFr) / Math.max(cFr, otherFr);
        return diff <= 0.05; // within 5%
      }
      return true;
    });
    if (dupes.length) {
      blockers.push(
        `Possible duplicate: ${dupes.length} trip(s) already exist for ${draft.vehicle} + ${String(draft.client).split(',')[0]} on ${date}`
          + (dupes[0]?.builty ? ` (builty ${dupes[0].builty})` : '')
      );
    }
  }

  return { warnings, blockers };
}

/** Active / in-progress trips with thin or negative margin. */
export function lowMarginActiveTrips(trips = [], pct = MARGIN_WARN_PCT) {
  return (trips || []).filter(t =>
    ['Booked', 'In Transit', 'Delivered'].includes(t.status) && isLowMarginTrip(t, pct)
  );
}

/**
 * Client credit heat rows: balance × aging band.
 * Aging = days since oldest billed unpaid-ish trip date vs creditDays.
 */
export function buildClientCreditHeat(clients = [], trips = []) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const billed = new Set(['Delivered', 'Invoiced', 'Paid']);

  return (clients || []).map(c => {
    const bal = Number(c.balance) || 0;
    const creditDays = Number(c.creditDays) || 30;
    const clientTrips = (trips || [])
      .filter(t => t.client === c.name && billed.has(t.status))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    // Payments settle the oldest trips first, so what is still owed belongs to
    // the newest trips. Walk back until they cover the balance.
    let left = bal;
    let oldest = null;
    for (let i = clientTrips.length - 1; i >= 0 && left > 0; i--) {
      oldest = clientTrips[i].date;
      left -= tripClientBilled(clientTrips[i]);
    }
    let daysOut = 0;
    if (oldest && bal > 0) {
      const d = new Date(oldest);
      if (!Number.isNaN(d.getTime())) {
        daysOut = Math.max(0, Math.floor((today - d) / 86400000));
      }
    }
    const overdueBy = Math.max(0, daysOut - creditDays);
    let band = 'ok';
    if (bal <= 0) band = 'clear';
    else if (overdueBy <= 0 && daysOut <= creditDays) band = 'ok';
    else if (overdueBy <= 15) band = 'watch';
    else if (overdueBy <= 45) band = 'late';
    else band = 'critical';

    const tripVol = clientTrips.length;
    const heatScore = bal <= 0 ? 0 : Math.min(100, Math.round(
      (Math.log10(bal + 1) / 7) * 50 + (overdueBy / 90) * 50
    ));

    return {
      id: c.id,
      name: c.name,
      phone: c.phone || '',
      contact: c.contact || '',
      balance: bal,
      creditDays,
      daysOut,
      overdueBy,
      tripVol,
      band,
      heatScore,
      oldest,
    };
  }).sort((a, b) => b.heatScore - a.heatScore || b.balance - a.balance);
}

/** Province × route profitability rows. */
export function buildProvinceRouteMatrix(trips = []) {
  const map = {};
  for (const t of trips || []) {
    const province = t.province || 'Punjab';
    const route = t.route || '—';
    const key = province + '||' + route;
    if (!map[key]) map[key] = { province, route, trips: 0, rev: 0, cost: 0, prof: 0 };
    map[key].trips += 1;
    map[key].rev += Number(t.cFreight) || 0;
    map[key].cost += (Number(t.vFreight) || 0) + (Number(t.vendorHalting) || 0) + (Number(t.vendorWeightStation) || 0);
    map[key].prof += Number(t.profit) || 0;
  }
  return Object.values(map)
    .map(r => ({
      ...r,
      margin: r.rev > 0 ? (r.prof / r.rev) * 100 : 0,
    }))
    .sort((a, b) => b.prof - a.prof);
}

/** Aggregate by province only. */
export function buildProvinceSummary(trips = []) {
  const map = {};
  for (const t of trips || []) {
    const p = t.province || 'Punjab';
    if (!map[p]) map[p] = { province: p, trips: 0, rev: 0, prof: 0 };
    map[p].trips += 1;
    map[p].rev += Number(t.cFreight) || 0;
    map[p].prof += Number(t.profit) || 0;
  }
  return Object.values(map)
    .map(r => ({ ...r, margin: r.rev > 0 ? (r.prof / r.rev) * 100 : 0 }))
    .sort((a, b) => b.prof - a.prof);
}

/** Vehicle scorecard from trips (+ optional expense tags by vehicle reg in desc). */
export function buildVehicleScorecard(fleet = [], trips = []) {
  return (fleet || []).map(v => {
    const vt = (trips || []).filter(t => t.vehicle === v.reg);
    const tripsN = vt.length;
    const rev = vt.reduce((s, t) => s + (Number(t.cFreight) || 0), 0);
    const prof = vt.reduce((s, t) => s + (Number(t.profit) || 0), 0);
    const deliveredLike = vt.filter(t => ['Delivered', 'Invoiced', 'Paid'].includes(t.status)).length;
    const onTimePct = tripsN ? (deliveredLike / tripsN) * 100 : 0;
    let insDays = null;
    if (v.ins) {
      insDays = Math.floor((new Date(v.ins) - new Date()) / 86400000);
    }
    return {
      id: v.id,
      reg: v.reg,
      type: v.type || '',
      status: v.status || '',
      trips: tripsN,
      rev,
      prof,
      avgProfit: tripsN ? Math.round(prof / tripsN) : 0,
      margin: rev > 0 ? (prof / rev) * 100 : 0,
      onTimePct,
      insDays,
    };
  }).sort((a, b) => b.prof - a.prof);
}

/** Driver scorecard from trip.driverId / driverName. */
export function buildDriverScorecard(staff = [], trips = []) {
  const drivers = (staff || []).filter(s =>
    /driver/i.test(s.pos || '') || (trips || []).some(t => t.driverId === s.id || t.driverName === s.name)
  );
  const byId = {};
  for (const d of drivers) {
    byId[d.id] = {
      id: d.id,
      name: d.name,
      pos: d.pos || '',
      trips: 0,
      rev: 0,
      prof: 0,
    };
  }
  // Also include names only on trips
  for (const t of trips || []) {
    let row = t.driverId && byId[t.driverId];
    if (!row && t.driverName) {
      const key = 'name:' + t.driverName;
      if (!byId[key]) {
        byId[key] = { id: key, name: t.driverName, pos: 'Driver', trips: 0, rev: 0, prof: 0 };
      }
      row = byId[key];
    }
    if (!row) continue;
    row.trips += 1;
    row.rev += Number(t.cFreight) || 0;
    row.prof += Number(t.profit) || 0;
  }
  return Object.values(byId)
    .filter(r => r.trips > 0 || /driver/i.test(r.pos || ''))
    .map(r => ({
      ...r,
      avgProfit: r.trips ? Math.round(r.prof / r.trips) : 0,
      margin: r.rev > 0 ? (r.prof / r.rev) * 100 : 0,
    }))
    .sort((a, b) => b.prof - a.prof);
}

/** Normalize PK mobile for wa.me (digits only, leading 92). */
export function toWhatsAppNumber(phone) {
  if (!phone) return '';
  let d = String(phone).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = '92' + d.slice(1);
  if (d.length === 10 && d.startsWith('3')) d = '92' + d;
  return d;
}

/** Build reminder text + wa.me URL for a client receivable. */
export function buildWhatsAppReminder(client, opts = {}) {
  const company = opts.companyName || 'PGT International';
  const phoneCompany = opts.companyPhone || '';
  const bal = Number(opts.balance != null ? opts.balance : client?.balance) || 0;
  const unpaid = opts.unpaidTrips || [];
  const lines = unpaid.slice(0, 5).map(t =>
    `• ${t.date || ''} ${t.vehicle || ''} ${t.builty ? 'Builty ' + t.builty : ''} — Rs ${(Number(t.cFreight) || 0).toLocaleString('en-PK')}`
  );
  const msg =
    `Assalam o Alaikum${client?.contact ? ' ' + client.contact : ''},\n\n`
    + `Reminder from *${company}* regarding outstanding balance for *${client?.name || 'your account'}*.\n\n`
    + `Outstanding: *Rs ${bal.toLocaleString('en-PK')}*\n`
    + (lines.length ? `\nOpen trips / invoices:\n${lines.join('\n')}\n` : '')
    + (unpaid.length > 5 ? `\n…and ${unpaid.length - 5} more\n` : '')
    + `\nPlease arrange payment at your earliest convenience.`
    + (phoneCompany ? `\nQueries: ${phoneCompany}` : '')
    + `\n\nThank you.`;
  const wa = toWhatsAppNumber(client?.phone);
  const url = wa
    ? `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`
    : '';
  return { message: msg, url, waNumber: wa };
}
