import { INSTALLMENT_HEAD } from './installments.js';

// Cash outflows are the original expense-register out total. Split only the
// existing asset-payment account; do not reclassify, estimate or double-count
// historical record-only payments. Other cash outflows are not all P&L costs.
export function cashOutflowParts(entries = []) {
  let exp = 0, assetExp = 0;
  for (const e of entries) {
    if (e.type !== 'out') continue;
    const amount = Number(e.amt) || 0;
    exp += amount;
    if (e.cat === INSTALLMENT_HEAD) assetExp += amount;
  }
  return { exp, assetExp, otherExp: exp - assetExp };
}
