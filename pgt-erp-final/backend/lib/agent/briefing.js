import { BILLED_STATUSES, tripClientBilled } from '../balances.js';
import { addDays } from './dates.js';
import { evaluateAlerts, fleetIssueRegs } from './alerts.js';
import {
  ageClients,
  ageVendors,
  bucketTotals,
  cashPosition,
  duplicateTrips,
  fbrReport,
  fleetReport,
  lowMarginTrips,
  summarizeTrips,
} from './shape.js';
import { pkr } from './text.js';

export function buildBriefing(input, { today }) {
  const yesterday = addDays(today, -1);
  const dayBefore = addDays(today, -2);
  const trips = input.trips || [];
  const yTrips = trips.filter(t => String(t.date).slice(0, 10) === yesterday);
  const prevTrips = trips.filter(t => String(t.date).slice(0, 10) === dayBefore);
  const yesterdayStats = summarizeTrips(yTrips);
  const previousStats = summarizeTrips(prevTrips);
  const billedYesterday = yTrips.filter(t => BILLED_STATUSES.includes(t.status));
  const newReceivables = billedYesterday.reduce((sum, t) => sum + tripClientBilled(t), 0);

  const agedClients = ageClients({
    clients: input.clients || [],
    trips: input.ledgerTrips || trips,
    payments: input.payments || [],
    today,
  });
  const agedVendors = ageVendors({
    vendors: input.vendors || [],
    trips: input.ledgerTrips || trips,
    payments: input.payments || [],
    today,
  });
  const cash = cashPosition({
    expenses: input.expenses || [],
    payments: input.payments || [],
    asOf: yesterday,
  });
  const fleet = fleetReport(input.fleet || [], {
    today,
    withinDays: (input.rules || []).find(rule => rule.kind === 'maintenance_due')?.threshold || 60,
  });
  const fbr = fbrReport(input.invoices || [], input.fbrCounts);
  const recent = trips.filter(t => String(t.date).slice(0, 10) >= addDays(today, -14));
  const anomalies = {
    lowMargin: lowMarginTrips(recent).slice(0, 8),
    duplicates: duplicateTrips(yTrips, recent.length ? recent : yTrips).slice(0, 8),
  };
  const alerts = evaluateAlerts({
    agedClients,
    fleetIssues: fleetIssueRegs(fleet),
    cash,
    rules: input.rules || [],
  });

  return {
    date: today,
    yesterday,
    currency: 'PKR',
    trips: {
      count: yesterdayStats.tripCount,
      revenue: yesterdayStats.revenue,
      profit: yesterdayStats.profit,
      byStatus: yesterdayStats.byStatus,
      previousDay: { count: previousStats.tripCount, revenue: previousStats.revenue, profit: previousStats.profit },
    },
    newReceivables: { amount: newReceivables, trips: billedYesterday.length },
    overdue: {
      buckets: bucketTotals(agedClients),
      total: agedClients.reduce((sum, client) => sum + client.balance, 0),
      clients: agedClients.slice(0, 8).map(client => ({
        name: client.name,
        balance: client.balance,
        oldestDays: client.oldestDays,
        dateIssues: client.dateIssues || [],
      })),
    },
    payables: {
      total: agedVendors.reduce((sum, vendor) => sum + vendor.balance, 0),
      top: agedVendors.slice(0, 5).map(vendor => ({ name: vendor.name, balance: vendor.balance })),
    },
    cash,
    fleet: {
      counts: fleet.counts,
      maintenance: fleet.maintenance.slice(0, 8),
      insuranceDue: fleet.insuranceDue.slice(0, 8),
    },
    fbr: { failed: fbr.failed, queued: fbr.queued, uncertain: fbr.uncertain, attention: fbr.attention.slice(0, 5) },
    anomalies,
    alerts,
  };
}

export function formatBriefingText(summary) {
  if (!summary) return 'No briefing.';
  const lines = [
    `PGT International — morning briefing ${summary.date}`,
    `Figures in PKR. Yesterday is ${summary.yesterday}. This note is read-only.`,
    '',
    `Trips yesterday: ${summary.trips.count} · revenue ${pkr(summary.trips.revenue)} · profit ${pkr(summary.trips.profit)}`,
    `Day before: ${summary.trips.previousDay.count} trips · revenue ${pkr(summary.trips.previousDay.revenue)}`,
    `New receivables (billed yesterday): ${pkr(summary.newReceivables.amount)} on ${summary.newReceivables.trips} trips`,
    `Receivables outstanding: ${pkr(summary.overdue.total)}`,
    `Aging 0-30 ${pkr(summary.overdue.buckets['0-30'])} · 31-60 ${pkr(summary.overdue.buckets['31-60'])} · 61-90 ${pkr(summary.overdue.buckets['61-90'])} · 90+ ${pkr(summary.overdue.buckets['90+'])}`,
  ];
  for (const client of summary.overdue.clients || []) {
    const age = client.oldestDays == null ? 'no usable invoice date' : `${client.oldestDays} days`;
    lines.push(`  ${client.name}: ${pkr(client.balance)} · ${age}`);
    for (const issue of client.dateIssues || []) {
      lines.push(`    Not aged: ${issue.ref}${issue.date ? ` (${issue.date})` : ''} — ${issue.reason}`);
    }
  }
  lines.push(`Payables outstanding: ${pkr(summary.payables.total)}`);
  for (const vendor of summary.payables.top || []) {
    lines.push(`  ${vendor.name}: ${pkr(vendor.balance)}`);
  }
  lines.push(`Cash position at start of ${summary.date}: ${pkr(summary.cash.position)} (in ${pkr(summary.cash.inflows)} / out ${pkr(summary.cash.outflows)})`);
  const maint = summary.fleet.maintenance.map(v => v.reg).join(', ') || 'none';
  const ins = summary.fleet.insuranceDue.map(v => `${v.reg} (${v.daysUntilExpiry}d)`).join(', ') || 'none';
  lines.push(`Fleet maintenance: ${maint}`);
  lines.push(`Insurance due: ${ins}`);
  lines.push(`FBR failed ${summary.fbr.failed} · queued ${summary.fbr.queued} · uncertain ${summary.fbr.uncertain}`);
  for (const row of summary.fbr.attention || []) {
    lines.push(`  ${row.localNumber} ${row.status}${row.error ? ` — ${row.error}` : ''}`);
  }
  if (summary.anomalies.lowMargin.length) {
    lines.push(`Low-margin trips: ${summary.anomalies.lowMargin.map(t => `#${t.id} ${t.client} ${t.marginPct}%`).join('; ')}`);
  } else {
    lines.push('Low-margin trips: none in the last 14 days');
  }
  if (summary.anomalies.duplicates.length) {
    lines.push(`Possible duplicates yesterday: ${summary.anomalies.duplicates.map(t => `#${t.id} ${t.vehicle}`).join('; ')}`);
  } else {
    lines.push('Possible duplicates yesterday: none');
  }
  if (summary.alerts?.length) {
    lines.push('Alerts:');
    for (const alert of summary.alerts) lines.push(`  - ${alert.message}`);
  }
  return lines.join('\n');
}
