import { todayIn } from './dates.js';
import { readOnlyPrisma } from './readOnly.js';
import { roleSatisfies } from './permissions.js';
import { resolveRules, evaluateAlerts, fleetIssueRegs } from './alerts.js';
import { loadBilledTrips, loadClients, loadExpenses, loadFleet, loadPayments } from './data.js';
import { ageClients, cashPosition, fleetReport } from './shape.js';

/** Dashboard alerts from the same read-only queries as the assistant. */
export async function collectLiveAlerts(prisma, { role, env = process.env, today = todayIn() } = {}) {
  const db = readOnlyPrisma(prisma);
  let stored = [];
  try {
    stored = await db.alertRule.findMany();
  } catch {
    stored = [];
  }
  const rules = resolveRules(stored, env);
  const financial = roleSatisfies(role, 'financial');
  const within = rules.find(rule => rule.kind === 'maintenance_due')?.threshold || 60;
  const [clients, billed, payments, fleetRows, expenses] = await Promise.all([
    financial ? loadClients(db) : Promise.resolve([]),
    financial ? loadBilledTrips(db) : Promise.resolve({ trips: [], truncated: false }),
    financial ? loadPayments(db) : Promise.resolve([]),
    loadFleet(db),
    financial ? loadExpenses(db) : Promise.resolve([]),
  ]);
  const aged = financial ? ageClients({ clients, trips: billed.trips, payments, today }) : [];
  const cash = financial ? cashPosition({ expenses, payments, asOf: today }) : null;
  const fleet = fleetReport(fleetRows, { today, withinDays: within });
  let alerts = evaluateAlerts({
    agedClients: aged,
    fleetIssues: fleetIssueRegs(fleet),
    cash,
    rules,
  });
  if (!financial) alerts = alerts.filter(alert => alert.kind === 'maintenance_due');
  return alerts;
}
