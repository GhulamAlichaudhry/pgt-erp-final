// Faster trip entry: copy a trip, reuse a client's usual details, and spot a builty number that is already used.
// The server uses the same builty check.

const known = (name, list) => (list.some(x => x.name === name) ? name : '');

/**
 * Details that repeat from trip to trip. Everything that belongs to one journey starts empty:
 * date, vehicle, driver, builty, BL, weight, freight amounts, halting, other charges and status.
 * A per-ton rate is kept, because the freight is only worked out after the new weight is entered.
 */
export function repeatDetails(trip) {
  const perTon = mode => mode === 'perTon';
  return {
    product: trip.product || '', route: trip.route || '', province: trip.province || 'Punjab',
    vtype: trip.vtype || '40 Ft Container', broker: trip.broker || '',
    freightMode: trip.freightMode || 'lumpSum', cRate: perTon(trip.freightMode) ? trip.cRate || '' : '',
    vFreightMode: trip.vFreightMode || 'lumpSum', vRate: perTon(trip.vFreightMode) ? trip.vRate || '' : '',
  };
}

/** Starting values for a new trip copied from another one. Removed clients and vendors are left empty. */
export function copyTrip(trip, clients, vendors) {
  const client = known(trip.client, clients);
  const party = clients.find(c => c.name === client);
  return {
    ...repeatDetails(trip),
    client, broker: known(trip.broker, vendors),
    // Tax follows the client's present settings, not an old invoice.
    isGSTInvoice: !!party?.isGSTClient, gstPct: party?.gstPct || '16', gstDeduct20: !!party?.gstDeduct20,
  };
}

/** The client's latest different jobs (route, product and vendor), newest first. */
export function usualJobs(trips, client, vendors, limit = 3) {
  if (!client) return [];
  const seen = new Set();
  const jobs = [];
  const mine = trips.filter(t => t.client === client && t.route)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || Number(b.id) - Number(a.id));
  for (const t of mine) {
    const key = [t.route, t.product, t.broker].join('|').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    jobs.push({ trip: t, details: { ...repeatDetails(t), broker: known(t.broker, vendors) } });
    if (jobs.length === limit) break;
  }
  return jobs;
}

/** "012688 " and "12688" are the same builty. */
export const builtyKey = v => String(v ?? '').trim().toLowerCase().replace(/^0+(?=.)/, '');

export function tripsWithBuilty(trips, builty, exceptId = null) {
  const key = builtyKey(builty);
  if (!key || key === '0') return [];
  return trips.filter(t => builtyKey(t.builty) === key && (exceptId == null || Number(t.id) !== Number(exceptId)));
}

export function builtyMessage(builty, matches) {
  if (!matches.length) return '';
  const t = matches[0];
  const name = x => (x && typeof x === 'object' ? x.name || x.reg : x) || '';
  return `Builty ${String(builty).trim()} is already used: ${t.date}, ${name(t.client).split(',')[0]}, ${name(t.vehicle)}${matches.length > 1 ? ` and ${matches.length - 1} more` : ''}`;
}
