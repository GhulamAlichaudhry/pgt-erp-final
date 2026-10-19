/** Same GST sequence as backend/lib/tax.js. Keep the two files in lockstep. */
export function computeGstInvoice({
  cFreight = 0,
  clientHalting = 0,
  gstPct = 16,
  gstDeduct20 = false,
  isGSTInvoice = false,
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
  const incomeTax = Math.round(totalInvoice * 0.06);
  const gstDeduction = gstDeduct20 ? Math.round(gstAmount * 0.20) : 0;
  return {
    gstAmount,
    gstDeduction,
    incomeTax,
    totalInvoice,
    invoiceTotal: totalInvoice - incomeTax - gstDeduction,
  };
}
