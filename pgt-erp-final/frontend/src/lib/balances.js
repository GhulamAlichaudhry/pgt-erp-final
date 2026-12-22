// Shared balance formulas — must match backend/lib/balances.js exactly.
// Keep BILLED_STATUSES and GST handling in sync with the backend.

export const BILLED_STATUSES = ['Delivered', 'Invoiced', 'Paid'];

/** Revenue and profit are counted on completed trips only. */
export const isBilled = t => BILLED_STATUSES.includes(t.status);

/** Profit still to come from trips that are booked or on the road. */
export const expectedProfit = (trips = []) => trips.filter(t => !isBilled(t)).reduce((s, t) => s + (Number(t.profit) || 0), 0);

/**
 * Amount billed to client for one trip (GST-aware).
 * invoiceTotal covers freight + halting after GST and tax. Weigh station is
 * charged on top, without GST, as on the FBR invoice.
 */
export function tripClientBilled(t) {
  const halt = t.clientHalting || 0;
  const wsc = t.weightStationCharges || 0;
  const base = (t.cFreight || 0) + halt + wsc;
  return t.isGSTInvoice && t.invoiceTotal ? t.invoiceTotal + wsc : base;
}

/** Amount owed to vendor for one trip. */
export function tripVendorOwed(t) {
  return (t.vFreight || 0) + (t.vendorHalting || 0) + (t.vendorWeightStation || 0) - (t.munshiyana || 0);
}

/**
 * Client balance = opening balance
 *   + Σ(cFreight + clientHalting + weightStationCharges)  [billed statuses; GST uses invoiceTotal]
 *   − Σ(client payments)
 */
export function computeClientBalance(client, trips, manualPayments) {
  const billedFreight = (trips || [])
    .filter(t => t.client === client.name && BILLED_STATUSES.includes(t.status))
    .reduce((s, t) => s + tripClientBilled(t), 0);
  const paid = (manualPayments || [])
    .filter(p => p.clientId === client.id)
    .reduce((s, p) => s + (p.amount || 0), 0);
  return (client.ob || 0) + billedFreight - paid;
}

/**
 * Vendor balance = opening balance
 *   + Σ(vFreight + vendorHalting + vendorWeightStation − munshiyana)  [billed statuses]
 *   − Σ(vendor payments)
 * Client halting never affects vendor; vendor and client WSC are independent.
 */
export function computeVendorBalance(vendor, trips, manualPayments) {
  const ob = vendor.ob || 0;
  const owedFreight = (trips || [])
    .filter(t => t.broker === vendor.name && BILLED_STATUSES.includes(t.status))
    .reduce((s, t) => s + tripVendorOwed(t), 0);
  const paid = (manualPayments || [])
    .filter(p => p.vendorId === vendor.id)
    .reduce((s, p) => s + (p.amount || 0), 0);
  return ob + owedFreight - paid;
}

/** Canonical trip profit formula (preview + save + backend). */
export function computeTripProfit({ cFr, wsc, ch, vFr, mu, vh, vwsc }) {
  return Math.round(
    (cFr || 0) + (wsc || 0) + (ch || 0) - (vFr || 0) + (mu || 0) - (vh || 0) - (vwsc || 0)
  );
}
