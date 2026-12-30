/**
 * Recompute and persist Client/Vendor.balance from trips + payments
 * using the same formulas as lib/balances.js (UI source of truth).
 */
import { computeClientBalance, computeVendorBalance } from './balances.js';

export function flattenTrip(t) {
  return {
    id: t.id,
    date: t.date,
    builty: t.builty || '',
    clientId: t.clientId,
    client: t.client?.name || '',
    broker: t.vendor?.name || '',
    status: t.status,
    cFreight: t.cFreight || 0,
    vFreight: t.vFreight || 0,
    clientHalting: t.clientHalting || 0,
    vendorHalting: t.vendorHalting || 0,
    weightStationCharges: t.weightStationCharges || 0,
    vendorWeightStation: t.vendorWeightStation || 0,
    munshiyana: t.munshiyana || 0,
    isGSTInvoice: t.isGSTInvoice || false,
    invoiceTotal: t.invoiceTotal || 0,
  };
}

export async function syncClientBalance(prisma, clientId) {
  if (!clientId) return null;
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) return null;
  const [trips, payments] = await Promise.all([
    prisma.trip.findMany({
      where: { clientId },
      include: { client: true, vendor: true },
    }),
    prisma.payment.findMany({ where: { clientId, partyType: 'client' } }),
  ]);
  const balance = computeClientBalance(client, trips.map(flattenTrip), payments);
  return prisma.client.update({ where: { id: clientId }, data: { balance } });
}

export async function syncVendorBalance(prisma, vendorId) {
  if (!vendorId) return null;
  const vendor = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!vendor) return null;
  const [trips, payments] = await Promise.all([
    prisma.trip.findMany({
      where: { vendorId },
      include: { client: true, vendor: true },
    }),
    prisma.payment.findMany({ where: { vendorId, partyType: 'vendor' } }),
  ]);
  const balance = computeVendorBalance(vendor, trips.map(flattenTrip), payments);
  return prisma.vendor.update({ where: { id: vendorId }, data: { balance } });
}

/** Attach live balances to client/vendor lists (does not require persist). */
export async function withLiveClientBalances(prisma, clients) {
  const [trips, payments] = await Promise.all([
    prisma.trip.findMany({ include: { client: true, vendor: true } }),
    prisma.payment.findMany({ where: { partyType: 'client' } }),
  ]);
  const flat = trips.map(flattenTrip);
  return clients.map(c => ({
    ...c,
    balance: computeClientBalance(c, flat, payments),
  }));
}

export async function withLiveVendorBalances(prisma, vendors) {
  const [trips, payments] = await Promise.all([
    prisma.trip.findMany({ include: { client: true, vendor: true } }),
    prisma.payment.findMany({ where: { partyType: 'vendor' } }),
  ]);
  const flat = trips.map(flattenTrip);
  return vendors.map(v => ({
    ...v,
    balance: computeVendorBalance(v, flat, payments),
  }));
}
