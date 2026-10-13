// Trip anomaly / margin helpers — keep thresholds aligned with frontend/src/lib/insights.js

export const MARGIN_WARN_PCT = 8;

export function findTripAnomalies(draft, existingTrips = [], excludeId = null) {
  const warnings = [];
  const blockers = [];
  if (!draft) return { warnings, blockers };

  const cFr = Number(draft.cFreight) || 0;
  const vFr = Number(draft.vFreight) || 0;
  const profit = Number(draft.profit);
  const hasProfit = Number.isFinite(profit) ? profit : null;

  if (cFr > 0 && vFr > cFr) {
    warnings.push(`Vendor freight (${vFr.toLocaleString()}) exceeds client freight (${cFr.toLocaleString()})`);
  }
  if (hasProfit != null && cFr > 0 && (hasProfit / cFr) * 100 < MARGIN_WARN_PCT) {
    warnings.push(`Low projected margin ${((hasProfit / cFr) * 100).toFixed(1)}% (below ${MARGIN_WARN_PCT}%)`);
  }
  if (hasProfit != null && hasProfit < 0) {
    warnings.push(`Projected profit is negative (${hasProfit.toLocaleString()})`);
  }

  const date = String(draft.date || '').slice(0, 10);
  const clientName = String(draft.clientName || draft.client || '').trim().toLowerCase();
  const vehicleReg = String(draft.vehicleReg || draft.vehicle || '').trim().toLowerCase();

  if (date && clientName && vehicleReg) {
    const dupes = (existingTrips || []).filter(t => {
      if (excludeId != null && Number(t.id) === Number(excludeId)) return false;
      const tDate = (t.date instanceof Date ? t.date.toISOString().slice(0, 10) : String(t.date || '')).slice(0, 10);
      if (tDate !== date) return false;
      const tClient = (t.client?.name || t.clientName || '').trim().toLowerCase();
      const tVeh = (t.vehicle?.reg || t.vehicleReg || '').trim().toLowerCase();
      if (tClient !== clientName || tVeh !== vehicleReg) return false;
      const otherFr = Number(t.cFreight) || 0;
      if (cFr > 0 && otherFr > 0) {
        const diff = Math.abs(otherFr - cFr) / Math.max(cFr, otherFr);
        return diff <= 0.05;
      }
      return true;
    });
    if (dupes.length) {
      blockers.push(
        `Possible duplicate: ${dupes.length} trip(s) already for same client + vehicle on ${date}`
      );
    }
  }

  return { warnings, blockers };
}
