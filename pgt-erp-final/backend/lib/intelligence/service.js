/**
 * Intelligence service: loads tenant-scoped data through the existing,
 * already-tested data loaders and composes the analysis modules.
 */
import { loadBriefingSnapshot } from '../agent/data.js';
import { ageClients, ageVendors, cashPosition, fbrReport } from '../agent/shape.js';
import { todayIn } from '../agent/dates.js';
import { buildForecast } from './forecast.js';
import { detectAnomalies, anomalySummary } from './anomalies.js';
import { answerQuestion } from './nl.js';

/**
 * Build the full intelligence snapshot. `prisma` must be the tenant-scoped
 * client from server.js — the route layer guarantees this.
 */
export async function buildIntelligence(prisma, { today = todayIn() } = {}) {
  const snapshot = await loadBriefingSnapshot(prisma, today);
  const agedClients = ageClients({
    clients: snapshot.clients, trips: snapshot.ledgerTrips,
    payments: snapshot.payments, today,
  });
  const agedVendors = ageVendors({
    vendors: snapshot.vendors, trips: snapshot.ledgerTrips,
    payments: snapshot.payments, today,
  });
  const cash = cashPosition({ expenses: snapshot.expenses, payments: snapshot.payments, asOf: today });
  const forecast = buildForecast({
    agedClients, agedVendors, expenses: snapshot.expenses,
    today, openingCash: cash.position,
  });
  const anomalies = detectAnomalies({
    trips: snapshot.trips, agedClients, agedVendors,
    fleet: snapshot.fleet, invoices: snapshot.invoices,
    fbrCounts: snapshot.fbrCounts, forecast, today,
  });
  return {
    asOf: today,
    truncated: snapshot.truncated,
    agedClients, agedVendors, cash, forecast, anomalies,
    summary: anomalySummary(anomalies),
    fbr: fbrReport(snapshot.invoices, snapshot.fbrCounts),
    trips: snapshot.trips,
    fleet: snapshot.fleet,
  };
}

/** Ask a natural-language question; answer is deterministic and role-aware. */
export function askIntelligence(intel, { question, role, today }) {
  return answerQuestion({
    question, role,
    today: today || intel.asOf,
    snapshot: {
      trips: intel.trips, fleet: intel.fleet,
      expenses: [], payments: [],
      fbrCounts: intel.fbr?.counts,
    },
    agedClients: intel.agedClients,
    agedVendors: intel.agedVendors,
    cash: intel.cash,
    forecast: intel.forecast,
    anomalies: intel.anomalies,
  });
}
