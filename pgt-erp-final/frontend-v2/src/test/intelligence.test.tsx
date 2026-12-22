import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const summary = {
  asOf: '2026-12-21',
  forecast: {
    points: [
      { day: 30, label: '30 days', inflow: 500000, outflow: 400000, net: 100000, cumulative: 300000, opex: 92000 },
      { day: 60, label: '60 days', inflow: 700000, outflow: 550000, net: 150000, cumulative: 350000, opex: 92000 },
      { day: 90, label: '90 days', inflow: 900000, outflow: 700000, net: 200000, cumulative: 400000, opex: 92000 },
    ],
    exposure: { receivables: 1500000, payables: 600000, monthlyOpex: 92000 },
    assumptions: ['Older balances have a lower chance of collection.'],
  },
  cash: { asOf: '2026-12-21', inflows: 500000, outflows: 300000, position: 200000 },
  anomalies: [],
  summary: { total: 2, bySeverity: { high: 1, medium: 1, low: 0 } },
  topReceivables: [{ name: 'Al-Falah Traders', balance: 1200000 }],
};

const anomalyRows = [
  { id: 'a1', kind: 'overdue', severity: 'high', title: 'Client overdue', detail: '45 days past terms', amount: 1200000, screen: 'ledgers' },
  { id: 'a2', kind: 'margin', severity: 'medium', title: 'Low-margin trip', detail: '4.2% margin', amount: 8600, screen: 'trips' },
];

vi.mock('../lib/api', () => ({
  api: {
    intelligenceSummary: vi.fn().mockResolvedValue(summary),
    intelligenceAnomalies: vi.fn().mockResolvedValue({ data: anomalyRows, summary: summary.summary }),
  },
}));

const { Intelligence } = await import('../pages/Intelligence');

describe('Intelligence page', () => {
  it('renders forecast KPIs, projection chart and detected signals', async () => {
    render(<MemoryRouter><Intelligence /></MemoryRouter>);

    expect(await screen.findByText('Cash-flow forecast')).toBeInTheDocument();
    expect(screen.getByText('30-day projection')).toBeInTheDocument();
    expect(screen.getByText('90-day projection')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Client overdue')).toBeInTheDocument());
    expect(screen.getByText('Low-margin trip')).toBeInTheDocument();
    expect(screen.getByText('Al-Falah Traders')).toBeInTheDocument();
  });
});
