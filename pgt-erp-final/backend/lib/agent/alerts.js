import { pkr } from './text.js';

export const ALERT_KINDS = ['overdue_days', 'maintenance_due', 'cash_below'];

function intEnv(value, fallback) {
  if (value == null || String(value).trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.round(n));
}

export function defaultRules(env = process.env) {
  const cashRaw = env.AGENT_ALERT_CASH_THRESHOLD;
  const cashSet = cashRaw != null && String(cashRaw).trim() !== '';
  return [
    { kind: 'overdue_days', threshold: intEnv(env.AGENT_ALERT_OVERDUE_DAYS, 30), enabled: true },
    { kind: 'maintenance_due', threshold: intEnv(env.AGENT_ALERT_MAINTENANCE_DAYS, 60), enabled: true },
    { kind: 'cash_below', threshold: cashSet ? intEnv(cashRaw, 0) : 0, enabled: cashSet },
  ];
}

export function resolveRules(stored, env = process.env) {
  const base = defaultRules(env);
  if (!stored?.length) return base;
  return base.map(rule => {
    const row = stored.find(item => item.kind === rule.kind);
    if (!row) return rule;
    return {
      kind: rule.kind,
      threshold: Math.max(0, Math.round(Number(row.threshold) || 0)),
      enabled: row.enabled !== false,
    };
  });
}

export function validateRuleInput(body) {
  const incoming = Array.isArray(body?.rules) ? body.rules : null;
  if (!incoming) return { error: 'rules array is required' };
  const rules = [];
  for (const kind of ALERT_KINDS) {
    const row = incoming.find(item => item?.kind === kind);
    if (!row) return { error: `Missing rule ${kind}` };
    const threshold = Number(row.threshold);
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1e12) {
      return { error: `${kind} threshold must be a number from 0` };
    }
    rules.push({ kind, threshold: Math.round(threshold), enabled: row.enabled !== false && row.enabled !== 'false' });
  }
  return { rules };
}

export function evaluateAlerts({ agedClients = [], fleetIssues = [], cash, rules = [] }) {
  const alerts = [];
  const byKind = Object.fromEntries(rules.map(rule => [rule.kind, rule]));

  const overdue = byKind.overdue_days;
  if (overdue?.enabled) {
    const rows = agedClients.filter(client => client.balance > 0 && client.oldestDays > overdue.threshold);
    if (rows.length) {
      const total = rows.reduce((sum, client) => sum + client.balance, 0);
      alerts.push({
        kind: 'overdue_days',
        level: 'err',
        page: 'clients',
        message: `${rows.length} client${rows.length === 1 ? '' : 's'} overdue more than ${overdue.threshold} days (${pkr(total)})`,
      });
    }
  }

  const maintenance = byKind.maintenance_due;
  if (maintenance?.enabled && fleetIssues.length) {
    alerts.push({
      kind: 'maintenance_due',
      level: 'warn',
      page: 'fleet',
      message: `${fleetIssues.length} vehicle${fleetIssues.length === 1 ? '' : 's'} in maintenance or insurance due within ${maintenance.threshold} days`,
    });
  }

  const cashRule = byKind.cash_below;
  if (cashRule?.enabled && cash && cash.position < cashRule.threshold) {
    alerts.push({
      kind: 'cash_below',
      level: 'warn',
      page: 'expenses',
      message: `Cash position ${pkr(cash.position)} is below ${pkr(cashRule.threshold)}`,
    });
  }

  return alerts;
}

export function fleetIssueRegs(report) {
  const seen = new Set();
  const issues = [];
  for (const row of [...(report?.maintenance || []), ...(report?.insuranceDue || [])]) {
    if (seen.has(row.reg)) continue;
    seen.add(row.reg);
    issues.push(row);
  }
  return issues;
}
