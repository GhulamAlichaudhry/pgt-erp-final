// Server side of the data checks: near-duplicate names, very small amounts,
// merging two names that are the same party, and the data health list.
import { similarNames, similarGroups, isSmallAmount, SMALL_AMOUNT, fullyPaidTrips, missingBuilty } from '../../frontend/src/lib/dataChecks.js';
import { syncClientBalance, syncVendorBalance, flattenTrip } from './syncBalances.js';

/** A 409 that the browser answers with a second "yes, save it". */
export const needsConfirm = (code, message, details) => Object.assign(new Error(message), { status: 409, code, details });
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const LIST = { client: 'client', vendor: 'vendor' };

/** Refuses an exact copy of a name, and asks once about a name that looks like one already there. */
export async function checkPartyName(db, kind, name, { exceptId = null, confirmed = false } = {}) {
  const clean = String(name || '').trim();
  if (!clean) throw fail('Write a name');
  const rows = await db[kind].findMany({ select: { id: true, name: true, isActive: true } });
  const others = rows.filter(r => r.id !== exceptId);
  const same = others.find(r => r.name.trim().toLowerCase() === clean.toLowerCase());
  if (same) throw fail(same.isActive ? `"${same.name}" is already in the ${LIST[kind]} list.` : `"${same.name}" was removed from the ${LIST[kind]} list earlier. Use another name.`, 409);
  if (confirmed) return clean;
  const hits = similarNames(clean, others.filter(r => r.isActive).map(r => r.name));
  if (hits.length) {
    throw needsConfirm('SIMILAR_NAME', `"${clean}" looks like ${hits.map(h => `"${h}"`).join(', ')}, already in the ${LIST[kind]} list.`, { similar: hits });
  }
  return clean;
}

/** Asks once before saving a payment or Cash Flow entry under Rs 100. */
export function checkSmallAmount(amount, confirmed) {
  if (!confirmed && isSmallAmount(amount)) {
    throw needsConfirm('SMALL_AMOUNT', `Rs ${Number(amount).toLocaleString()} is a very small amount.`, { amount: Number(amount), below: SMALL_AMOUNT });
  }
}

/**
 * Moves everything of one client or vendor onto another and retires the first name.
 * Totals do not change: the same trips and payments are only counted under one name.
 */
export async function mergeParty(db, kind, fromId, intoId) {
  if (!Number.isInteger(fromId) || !Number.isInteger(intoId)) throw fail('Choose the two names to merge');
  if (fromId === intoId) throw fail('Choose two different names');
  return db.$transaction(async tx => {
    const [from, into] = await Promise.all([tx[kind].findUnique({ where: { id: fromId } }), tx[kind].findUnique({ where: { id: intoId } })]);
    if (!from || !into) throw fail('Name not found', 404);
    if (!from.isActive || !into.isActive) throw fail('Both names must still be in the list');
    if(kind==='vendor'&&await tx.vendorFundEntry.count({where:{vendorId:fromId,type:'out',status:{in:['Pending','Approved']}}}))throw fail('Vendor has trip-fund history; reconcile before merging.',409);
    const key = kind === 'client' ? 'clientId' : 'vendorId';
    const moved = {
      trips: (await tx.trip.updateMany({ where: { [key]: fromId }, data: { [key]: intoId } })).count,
      payments: (await tx.payment.updateMany({ where: { [key]: fromId }, data: { [key]: intoId } })).count,
      ledgerEntries: (await tx.ledgerEntry.updateMany({ where: { [key]: fromId }, data: { [key]: intoId } })).count,
    };
    if (kind === 'client') {
      moved.taxInvoices = (await tx.taxInvoice.updateMany({ where: { clientId: fromId }, data: { clientId: intoId } })).count;
      await tx.reminderLog.updateMany({ where: { clientId: fromId }, data: { clientId: intoId } });
    } else {
      moved.vehicles = (await tx.fleet.updateMany({ where: { brokerId: fromId }, data: { brokerId: intoId } })).count;
    }
    // Trips in the recycle bin name the party; point them at the kept name so they can still be restored.
    const field = kind === 'client' ? 'client' : 'broker';
    for (const row of await tx.deletedTrip.findMany({ where: { isRestored: false, snapshot: { contains: from.name } } })) {
      const snap = JSON.parse(row.snapshot);
      if (snap[field] === from.name) await tx.deletedTrip.update({ where: { id: row.id }, data: { snapshot: JSON.stringify({ ...snap, [field]: into.name }) } });
    }
    // The kept name takes the opening balance and any details it was missing.
    const fill = kind === 'client' ? ['contact', 'phone', 'email', 'address', 'ntnCnic'] : ['phone', 'bank'];
    const extra = Object.fromEntries(fill.filter(f => !into[f] && from[f]).map(f => [f, from[f]]));
    await tx[kind].update({ where: { id: intoId }, data: { ob: (into.ob || 0) + (from.ob || 0), ...extra } });
    const retired = `${from.name} (merged into ${into.name})`.slice(0, 180);
    await tx[kind].update({ where: { id: fromId }, data: { ob: 0, isActive: false, name: `${retired} #${from.id}` } });
    const sync = kind === 'client' ? syncClientBalance : syncVendorBalance;
    await sync(tx, fromId);
    const kept = await sync(tx, intoId);
    return { from: { id: from.id, name: from.name, ob: from.ob }, into: kept, moved };
  },{isolationLevel:'Serializable'});
}

/** Client trips the money received already covers, for every active client (or one). */
export async function paidSuggestions(db, clientId = null) {
  const where = { isActive: true, ...(clientId ? { id: clientId } : {}) };
  const [clients, trips, payments] = await Promise.all([
    db.client.findMany({ where, orderBy: { name: 'asc' } }),
    db.trip.findMany({ where: clientId ? { clientId } : {}, include: { client: true, vendor: true, vehicle: true } }),
    db.payment.findMany({ where: { partyType: 'client', ...(clientId ? { clientId } : {}) } }),
  ]);
  const flat = trips.map(t => ({ ...flattenTrip(t), vehicle: t.vehicle?.reg || '' }));
  return clients
    .map(c => ({ clientId: c.id, client: c.name, trips: fullyPaidTrips(c, flat, payments) }))
    .filter(r => r.trips.length)
    .map(r => ({ ...r, total: r.trips.reduce((s, t) => s + t.amount, 0) }));
}

/** Everything that most likely needs fixing, in one list. Reads only. */
export async function dataHealth(db) {
  const [clients, vendors, trips, payments, expenses, staff, suggestions] = await Promise.all([
    db.client.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
    db.vendor.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
    db.trip.findMany({ include: { client: true, vendor: true, vehicle: true }, orderBy: [{ date: 'desc' }, { id: 'desc' }] }),
    db.payment.findMany({ include: { client: true, vendor: true }, orderBy: { date: 'desc' } }),
    db.expense.findMany({ where: { amt: { lt: SMALL_AMOUNT } }, orderBy: { date: 'desc' } }),
    db.staff.findMany({ where: { status: 'Active' } }),
    paidSuggestions(db),
  ]);
  const flat = trips.map(t => ({ ...flattenTrip(t), vehicle: t.vehicle?.reg || '', broker: t.vendor?.name || '' }));
  const noBuilty = flat.filter(missingBuilty);
  return {
    similarClients: similarGroups(clients),
    similarVendors: similarGroups(vendors),
    smallPayments: payments.filter(p => isSmallAmount(p.amount)).map(p => ({
      id: p.id, date: p.date, amount: p.amount, partyType: p.partyType, party: p.client?.name || p.vendor?.name || '',
    })),
    smallExpenses: expenses.map(e => ({ id: e.id, date: e.date, cat: e.cat, desc: e.desc, amt: e.amt, type: e.type })),
    noBuilty: { count: noBuilty.length, recent: noBuilty.slice(0, 20).map(t => ({ id: t.id, date: t.date, client: t.client, vehicle: t.vehicle, status: t.status })) },
    paidToMark: { trips: suggestions.reduce((s, r) => s + r.trips.length, 0), clients: suggestions.length },
    advances: staff
      .filter(s => (s.advance || 0) > (s.salary || 0) && (s.salary || 0) > 0 && !(s.deduction > 0))
      .map(s => ({ id: s.id, name: s.name, advance: s.advance, salary: s.salary })),
  };
}
