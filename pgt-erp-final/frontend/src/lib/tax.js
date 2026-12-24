/**
 * Income tax the client withholds from a transport bill (section 153). The Finance Act 2026
 * raised it from 6% to 7% on 1 July 2026. Staff can choose the other rate on any trip.
 */
export const WHT_RATES = [6, 7];
export const whtRateOn = date => (String(date || '9999') < '2026-07-01' ? 6 : 7);

/** The rate a saved GST trip was worked out with, read back from its own amounts. */
export function tripWhtRate(t) {
  const total = (Number(t?.cFreight) || 0) + (Number(t?.clientHalting) || 0) + (Number(t?.gstAmount) || 0);
  const pct = total > 0 ? Math.round((Number(t?.incomeTax) || 0) / total * 100) : 0;
  return t?.isGSTInvoice && WHT_RATES.includes(pct) ? pct : whtRateOn(t?.date);
}

/** The rates used by these trips, for a heading: '6%', '7%' or '6% / 7%'. */
export const whtLabel = trips => [...new Set((trips || []).filter(t => t.isGSTInvoice).map(tripWhtRate))].sort().map(r => `${r}%`).join(' / ');

/** Same GST sequence as backend/lib/tax.js. Keep the two files in lockstep. */
export function computeGstInvoice({
  cFreight = 0,
  clientHalting = 0,
  gstPct = 16,
  gstDeduct20 = false,
  isGSTInvoice = false,
  whtPct = 6,
} = {}) {
  const cf = Math.round(Number(cFreight) || 0);
  const ch = Math.round(Number(clientHalting) || 0);
  if (!isGSTInvoice || cf <= 0) {
    return { gstAmount: 0, gstDeduction: 0, incomeTax: 0, invoiceTotal: cf, totalInvoice: cf };
  }
  const pct = Number(gstPct) || 16;
  const subTotal = cf + ch;
  const gstAmount = Math.round(subTotal * pct / 100);
  const totalInvoice = subTotal + gstAmount;
  const incomeTax = Math.round(totalInvoice * (WHT_RATES.includes(Number(whtPct)) ? Number(whtPct) : 6) / 100);
  const gstDeduction = gstDeduct20 ? Math.round(gstAmount * 0.20) : 0;
  return {
    gstAmount,
    gstDeduction,
    incomeTax,
    totalInvoice,
    invoiceTotal: totalInvoice - incomeTax - gstDeduction,
  };
}
