import { useMemo, useState } from 'react';
import { api, downloadExcel } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { money } from '../lib/format';
import {
  BILLED_STATUSES, buildClientLedger, buildVendorLedger, tripClientBilled, tripVendorOwed,
  buildProvinceRouteMatrix, buildProvinceSummary, buildVehicleScorecard, buildDriverScorecard,
  lowMarginActiveTrips, MARGIN_WARN_PCT, computePayrollPreview, computeClientBalance, computeVendorBalance,
} from '../lib/formulas';
import { Badge, Card, EmptyState, PageHeader, StatCard, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const num = (v: unknown) => Number(v) || 0;

function printHTML(title: string, body: string, orientation: 'portrait' | 'landscape' = 'portrait') {
  const w = window.open('', '_blank', 'width=1100,height=800');
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:Arial,sans-serif;font-size:11px;color:#1B2A4A;margin:24px}
    h1{font-size:20px;margin:0 0 4px} h2{font-size:14px;margin:18px 0 8px}
    .sub{color:#64748B;font-size:10px;margin-bottom:14px}
    .kpis{display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap}
    .kpi{border:1px solid #E2E8F0;border-radius:8px;padding:9px 13px;min-width:130px}
    .kpi span{display:block;font-size:9px;color:#64748B;text-transform:uppercase} .kpi strong{font-size:15px}
    table{width:100%;border-collapse:collapse;margin-bottom:14px} th,td{border:1px solid #E2E8F0;padding:6px 8px;text-align:left}
    th{background:#1B2A4A;color:#fff;font-size:10px;text-transform:uppercase} tr:nth-child(even) td{background:#F8FAFC}
    .r{text-align:right} .tot{font-weight:700;background:#EFF6FF!important}
    .pos{color:#166534} .neg{color:#991B1B} .foot{margin-top:24px;color:#64748B;font-size:9px}
    @page{size:${orientation}}
  </style></head><body>${body}<div class="foot">PGT International (Private) Limited · Generated ${new Date().toLocaleString()}</div></body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 350);
}

function tableHTML(title: string, headers: string[], rows: (string | number)[][], kpis: [string, string][] = [], orientation: 'portrait' | 'landscape' = 'landscape') {
  const kpiHTML = kpis.length ? `<div class="kpis">${kpis.map(([l, v]) => `<div class="kpi"><span>${esc(l)}</span><strong>${esc(v)}</strong></div>`).join('')}</div>` : '';
  const body = `<h1>${esc(title)}</h1><div class="sub">PGT International (Private) Limited · ${new Date().toLocaleDateString()}</div>${kpiHTML}
    <table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i > 0 && typeof c !== 'string' ? 'r' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}
    </tbody></table>`;
  printHTML(title, body, orientation);
}

type Report = { id: string; title: string; desc: string; section: string; icon: string; run: () => void };
const SECTIONS = ['Financial Reports', 'Invoices & Ledgers', 'Operations Reports', 'HR & Admin'];

export function ReportsPage() {
  const toast = useToast();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [selClient, setSelClient] = useState('');
  const [selVendor, setSelVendor] = useState('');

  const trips = useAsync(() => api.trips({ all: true }).then(r => r.data || []), []);
  const clients = useAsync(() => api.clients(), []);
  const vendors = useAsync(() => api.vendors(), []);
  const fleet = useAsync(() => api.fleet(), []);
  const staff = useAsync(() => api.staff(), []);
  const expenses = useAsync(() => api.expenses(), []);
  const payroll = useAsync(() => api.payroll(), []);
  const payments = useAsync(() => api.payments(), []);

  const T = trips.data || [], C = clients.data || [], V = vendors.data || [], F = fleet.data || [];
  const S = staff.data || [], E = expenses.data || [], PR = payroll.data || [], PAY = payments.data || [];
  const periodTrips = T.filter(t => String(t.date || '').slice(0, 7) === month);
  const billed = T.filter(t => BILLED_STATUSES.includes(t.status));
  const totRev = billed.reduce((s, t) => s + num(t.cFreight), 0);
  const totProf = billed.reduce((s, t) => s + num(t.profit), 0);
  const margin = totRev ? (totProf / totRev) * 100 : 0;

  const reports = useMemo<Report[]>(() => {
    const client = C.find(c => c.name === selClient);
    const vendor = V.find(v => v.name === selVendor);
    const list: Report[] = [
      { id: 'pnl', title: 'P&L Statement', desc: 'Full profit & loss with cost breakdown, GST and pass-through', section: SECTIONS[0], icon: 'trendUp', run: () => {
        const rows = periodTrips;
        const rev = rows.reduce((s, t) => s + num(t.cFreight), 0);
        const mu = rows.reduce((s, t) => s + num(t.munshiyana), 0);
        const ls = rows.reduce((s, t) => s + num(t.localShift), 0);
        const prof = rows.reduce((s, t) => s + num(t.profit), 0);
        const gst = rows.reduce((s, t) => s + num(t.gstAmount), 0);
        tableHTML(`PROFIT & LOSS STATEMENT — ${month}`, ['Particulars', 'Amount (PKR)'], [
          ['Client freight', Math.round(rev)], ['Client halting', Math.round(rows.reduce((s, t) => s + num(t.clientHalting), 0))],
          ['Weight station (client)', Math.round(rows.reduce((s, t) => s + num(t.weightStationCharges), 0))],
          ['GST collected', Math.round(gst)], ['Vendor freight', -Math.round(rows.reduce((s, t) => s + num(t.vFreight), 0))],
          ['Vendor halting', -Math.round(rows.reduce((s, t) => s + num(t.vendorHalting), 0))],
          ['Vendor weight station', -Math.round(rows.reduce((s, t) => s + num(t.vendorWeightStation), 0))],
          ['Munshiyana (income)', Math.round(mu)], ['Local / shift (pass-through)', Math.round(ls)],
          ['NET PROFIT', Math.round(prof)],
        ], [['Period', month], ['Trips', String(rows.length)], ['Revenue', money(rev)], ['Net profit', money(prof)], ['Margin', margin.toFixed(1) + '%']], 'portrait');
      } },
      { id: 'parties', title: 'Parties Balance', desc: 'Client outstanding balances and receivables', section: SECTIONS[0], icon: 'clients', run: () => tableHTML('PARTIES BALANCE',
        ['#', 'Client', 'Contact', 'Phone', 'Credit days', 'Opening', 'Outstanding'],
        C.map((c, i) => [i + 1, c.name, c.contact || '', c.phone || '', c.creditDays || 30, Math.round(num(c.ob)), Math.round(computeClientBalance(c, T, PAY))]),
        [['Clients', String(C.length)], ['Total receivable', money(C.reduce((s, c) => s + computeClientBalance(c, T, PAY), 0))]]) },
      { id: 'brokers', title: 'Brokers Payable', desc: 'Vendor and broker outstanding payable accounts', section: SECTIONS[0], icon: 'vendors', run: () => tableHTML('BROKERS PAYABLE',
        ['#', 'Vendor', 'Phone', 'Bank', 'Opening', 'Payable'],
        V.map((v, i) => [i + 1, v.name, v.phone || '', v.bank || '', Math.round(num(v.ob)), Math.round(computeVendorBalance(v, T, PAY))]),
        [['Vendors', String(V.length)], ['Total payable', money(V.reduce((s, v) => s + computeVendorBalance(v, T, PAY), 0))]]) },
      { id: 'aging', title: 'Receivables Aging', desc: 'Overdue analysis by credit days', section: SECTIONS[0], icon: 'clock', run: () => {
        const today = new Date();
        const rows = C.map(c => {
          const bal = computeClientBalance(c, T, PAY);
          const oldest = T.filter(t => t.client === c.name && BILLED_STATUSES.includes(t.status)).map(t => String(t.date)).sort()[0];
          const days = oldest ? Math.max(0, Math.floor((today.getTime() - new Date(oldest).getTime()) / 864e5)) : 0;
          const overdue = Math.max(0, days - num(c.creditDays || 30));
          return [c.name, Math.round(bal), String(c.creditDays || 30), days, overdue, overdue > 45 ? 'Critical' : overdue > 15 ? 'Late' : overdue > 0 ? 'Watch' : 'OK'];
        });
        tableHTML('RECEIVABLES AGING', ['Client', 'Balance', 'Credit days', 'Days out', 'Overdue by', 'Band'], rows, [['Clients', String(rows.length)]]);
      } },
      { id: 'client-invoice', title: 'Client Invoice', desc: 'GST or standard invoice with full breakdown', section: SECTIONS[1], icon: 'receipt', run: () => {
        if (!client) { toast('Select a client on the Reports page first', 'error'); return; }
        const rows = T.filter(t => t.client === client.name && BILLED_STATUSES.includes(t.status));
        tableHTML(`CLIENT INVOICE — ${client.name}`, ['Date', 'Builty', 'Vehicle', 'Product', 'Route', 'Freight', 'Halting', 'WSC', 'GST', 'Net receivable'],
          rows.map(t => [t.date, t.builty || '', t.vehicle || '', t.product || '', t.route || '', Math.round(num(t.cFreight)), Math.round(num(t.clientHalting)), Math.round(num(t.weightStationCharges)), Math.round(num(t.gstAmount)), Math.round(num(t.invoiceTotal) || tripClientBilled(t))]),
          [['Client', client.name], ['GST', client.isGSTClient ? `${client.gstPct}%` : 'No'], ['Trips', String(rows.length)], ['Total', money(rows.reduce((s, t) => s + tripClientBilled(t), 0))]], 'portrait');
      } },
      { id: 'client-ledger', title: 'Client Ledger', desc: 'Account statement with GST breakdown and running balance', section: SECTIONS[1], icon: 'file', run: () => {
        if (!client) { toast('Select a client on the Reports page first', 'error'); return; }
        const entries = buildClientLedger(client, T, PAY);
        tableHTML(`CLIENT LEDGER — ${client.name}`, ['Date', 'Voucher', 'Description', 'Debit', 'Credit', 'Balance'],
          entries.map(e => [e.date, e.vno, e.desc, Math.round(e.debit), Math.round(e.credit), Math.round(e.balance)]),
          [['Client', client.name], ['Closing balance', money(entries.at(-1)?.balance || 0)]], 'portrait');
      } },
      { id: 'vendor-ledger', title: 'Vendor Ledger', desc: 'Broker payment history, halting and munshiyana', section: SECTIONS[1], icon: 'file', run: () => {
        if (!vendor) { toast('Select a vendor on the Reports page first', 'error'); return; }
        const entries = buildVendorLedger(vendor, T, PAY);
        tableHTML(`VENDOR LEDGER — ${vendor.name}`, ['Date', 'Voucher', 'Description', 'Debit', 'Credit', 'Balance'],
          entries.map(e => [e.date, e.vno, e.desc, Math.round(e.debit), Math.round(e.credit), Math.round(e.balance)]),
          [['Vendor', vendor.name], ['Closing balance', money(entries.at(-1)?.balance || 0)]], 'portrait');
      } },
      { id: 'vendor-advice', title: 'Vendor Payment Advice', desc: 'Net payable: Freight + halting + WSC − munshiyana', section: SECTIONS[1], icon: 'bank', run: () => {
        if (!vendor) { toast('Select a vendor on the Reports page first', 'error'); return; }
        const rows = T.filter(t => t.broker === vendor.name && BILLED_STATUSES.includes(t.status));
        tableHTML(`VENDOR PAYMENT ADVICE — ${vendor.name}`, ['Date', 'Builty', 'Vehicle', 'Vendor freight', 'Halting', 'WSC', 'Munshiyana', 'Net payable'],
          rows.map(t => [t.date, t.builty || '', t.vehicle || '', Math.round(num(t.vFreight)), Math.round(num(t.vendorHalting)), Math.round(num(t.vendorWeightStation)), Math.round(num(t.munshiyana)), Math.round(tripVendorOwed(t))]),
          [['Vendor', vendor.name], ['Net payable', money(rows.reduce((s, t) => s + tripVendorOwed(t), 0))]], 'portrait');
      } },
      { id: 'logbook', title: 'Monthly Log Book', desc: 'Complete trip register with GST, halting and all charges', section: SECTIONS[2], icon: 'trips', run: () => tableHTML(`MONTHLY LOG BOOK — ${month}`,
        ['Date', 'Client', 'Broker', 'Vehicle', 'Product', 'Route', 'Province', 'Weight', 'cFreight', 'vFreight', 'Munshiyana', 'Halting', 'WSC', 'Profit', 'Status'],
        periodTrips.map(t => [t.date, t.client || '', t.broker || '', t.vehicle || '', t.product || '', t.route || '', t.province || '', t.weight || '', Math.round(num(t.cFreight)), Math.round(num(t.vFreight)), Math.round(num(t.munshiyana)), Math.round(num(t.clientHalting)), Math.round(num(t.weightStationCharges)), Math.round(num(t.profit)), t.status]),
        [['Month', month], ['Trips', String(periodTrips.length)], ['Revenue', money(periodTrips.reduce((s, t) => s + num(t.cFreight), 0))]]) },
      { id: 'fleet', title: 'Fleet Status', desc: 'Vehicle utilization, insurance expiry and on-trip status', section: SECTIONS[2], icon: 'fleet', run: () => tableHTML('FLEET STATUS',
        ['Reg', 'Type', 'Owner', 'Status', 'Trips', 'Revenue', 'Profit', 'Insurance'],
        buildVehicleScorecard(F, T).map(v => [v.reg, v.type, F.find(f => f.id === v.id)?.owner || '', v.status, v.trips, Math.round(v.rev), Math.round(v.prof), v.insDays == null ? '—' : `${v.insDays}d`]),
        [['Vehicles', String(F.length)], ['On trip', String(F.filter(f => f.status === 'On Trip').length)]]) },
      { id: 'routes', title: 'Route Profitability', desc: 'Best and worst routes by revenue, cost and margin', section: SECTIONS[2], icon: 'gauge', run: () => {
        const map: Record<string, any> = {};
        billed.forEach(t => { const k = `${t.province || 'Punjab'} · ${t.route || '—'}`; if (!map[k]) map[k] = { cnt: 0, rev: 0, vc: 0, prof: 0 }; map[k].cnt++; map[k].rev += num(t.cFreight); map[k].vc += num(t.vFreight); map[k].prof += num(t.profit); });
        const rows = Object.entries(map).sort((a, b) => (b[1].prof - a[1].prof));
        tableHTML('ROUTE PROFITABILITY', ['Route', 'Trips', 'Revenue', 'Vendor cost', 'Net profit', 'Margin %'],
          rows.map(([r, d]: any) => [r, d.cnt, Math.round(d.rev), Math.round(d.vc), Math.round(d.prof), d.rev ? ((d.prof / d.rev) * 100).toFixed(1) : '0']),
          [['Routes', String(rows.length)], ['Best route profit', money(rows.length ? (rows[0][1] as any).prof : 0)]]);
      } },
      { id: 'client-revenue', title: 'Client Wise Revenue', desc: 'Revenue, trips and outstanding per client', section: SECTIONS[2], icon: 'clients', run: () => {
        const map: Record<string, any> = {};
        billed.forEach(t => { const k = t.client || 'Unknown'; if (!map[k]) map[k] = { t: 0, rev: 0, prof: 0 }; map[k].t++; map[k].rev += num(t.cFreight); map[k].prof += num(t.profit); });
        const rows = Object.entries(map).sort((a, b) => (b[1].rev - a[1].rev));
        tableHTML('CLIENT-WISE REVENUE', ['Client', 'Trips', 'Revenue', 'Net profit', 'Margin %', 'Outstanding'],
          rows.map(([name, d]: any) => [name, d.t, Math.round(d.rev), Math.round(d.prof), d.rev ? ((d.prof / d.rev) * 100).toFixed(1) : '0', Math.round(num(C.find(c => c.name === name)?.balance))]),
          [['Clients', String(rows.length)], ['Total revenue', money(totRev)]]);
      } },
      { id: 'province', title: 'Province-wise Report', desc: 'Revenue, profit and trips by province', section: SECTIONS[2], icon: 'pin', run: () => {
        const rows = buildProvinceSummary(billed);
        tableHTML('PROVINCE-WISE REPORT', ['Province', 'Trips', 'Revenue', 'Net profit', 'Margin %'],
          rows.map(r => [r.province, r.trips, Math.round(r.rev), Math.round(r.prof), r.margin.toFixed(1)]),
          [['Provinces', String(rows.length)], ['Revenue', money(totRev)]]);
      } },
      { id: 'province-route', title: 'Province × Route Matrix', desc: 'Margin by province and route', section: SECTIONS[2], icon: 'layers', run: () => {
        const rows = buildProvinceRouteMatrix(billed);
        tableHTML('PROVINCE × ROUTE MATRIX', ['Province', 'Route', 'Trips', 'Revenue', 'Cost', 'Profit', 'Margin %'],
          rows.map(r => [r.province, r.route, r.trips, Math.round(r.rev), Math.round(r.cost), Math.round(r.prof), r.margin.toFixed(1)]),
          [['Combinations', String(rows.length)]]);
      } },
      { id: 'vehicles', title: 'Vehicle Scorecard', desc: 'Trips, profit, margin and insurance days per vehicle', section: SECTIONS[2], icon: 'fleet', run: () => {
        const rows = buildVehicleScorecard(F, T);
        tableHTML('VEHICLE SCORECARD', ['Reg', 'Type', 'Trips', 'Revenue', 'Profit', 'Avg profit', 'Margin %', 'On-time %', 'Insurance days'],
          rows.map(v => [v.reg, v.type, v.trips, Math.round(v.rev), Math.round(v.prof), v.avgProfit, v.margin.toFixed(1), v.onTimePct.toFixed(0), v.insDays ?? '—']),
          [['Vehicles', String(rows.length)]]);
      } },
      { id: 'drivers', title: 'Driver Scorecard', desc: 'Trips, revenue and profit by assigned driver', section: SECTIONS[2], icon: 'clients', run: () => {
        const rows = buildDriverScorecard(S, T);
        tableHTML('DRIVER SCORECARD', ['Driver', 'Position', 'Trips', 'Revenue', 'Profit', 'Avg profit', 'Margin %'],
          rows.map(r => [r.name, r.pos, r.trips, Math.round(r.rev), Math.round(r.prof), r.avgProfit, r.margin.toFixed(1)]),
          [['Drivers', String(rows.length)]]);
      } },
      { id: 'low-margin', title: 'Low-Margin Trips', desc: `Active trips under ${MARGIN_WARN_PCT}% margin`, section: SECTIONS[2], icon: 'alert', run: () => {
        const rows = lowMarginActiveTrips(T);
        tableHTML('LOW-MARGIN TRIPS', ['Date', 'Client', 'Vehicle', 'Route', 'Freight', 'Profit', 'Margin %', 'Status'],
          rows.map(t => [t.date, t.client || '', t.vehicle || '', t.route || '', Math.round(num(t.cFreight)), Math.round(num(t.profit)), ((num(t.profit) / num(t.cFreight)) * 100).toFixed(1), t.status]),
          [['Trips', String(rows.length)], ['Threshold', `${MARGIN_WARN_PCT}%`]]);
      } },
      { id: 'staff', title: 'Staff & Payroll', desc: 'Employee salary, advances and payroll history', section: SECTIONS[3], icon: 'clients', run: () => {
        const pv = computePayrollPreview(S);
        tableHTML('STAFF & PAYROLL', ['Name', 'Position', 'Gross', 'Advance deducted', 'Other', 'Net pay', 'Bank'],
          pv.rows.map(r => [r.name, r.pos || '', Math.round(r.gross), Math.round(r.advanceDeducted), Math.round(r.other), Math.round(r.netPay), r.bank || 'Cash']),
          [['Staff', String(pv.rows.length)], ['Gross', money(pv.gross)], ['Net', money(pv.net)]], 'portrait');
      } },
      { id: 'cash', title: 'Cash Register', desc: 'Office expenses with running balance', section: SECTIONS[3], icon: 'finance', run: () => {
        const rows = [...E].sort((a, b) => String(a.date).localeCompare(String(b.date)));
        let bal = 0;
        tableHTML('CASH REGISTER', ['Date', 'Category', 'Description', 'In', 'Out', 'Running balance'],
          rows.map(e => { bal += e.type === 'in' ? num(e.amt) : -num(e.amt); return [e.date, e.cat || '', e.desc || '', e.type === 'in' ? Math.round(num(e.amt)) : '', e.type === 'out' ? Math.round(num(e.amt)) : '', Math.round(bal)]; }),
          [['Entries', String(rows.length)], ['Closing balance', money(bal)]], 'portrait');
      } },
      { id: 'voucher', title: 'Payment Voucher', desc: 'Vendor payment receipt for records', section: SECTIONS[3], icon: 'bank', run: () => {
        if (!vendor) { toast('Select a vendor on the Reports page first', 'error'); return; }
        tableHTML('PAYMENT VOUCHER', ['Field', 'Value'], [
          ['Paid to', vendor.name], ['Bank name', vendor.bank || '—'], ['Account type', 'Current Account'],
          ['Payment method', 'Online Bank Transfer'], ['Reference', 'As per agreement'],
          ['Payable', money(computeVendorBalance(vendor, T, PAY))],
        ], [['Vendor', vendor.name]], 'portrait');
      } },
    ];
    return list;
  }, [C, V, F, S, E, PR, PAY, T, month, periodTrips, selClient, selVendor, totRev, totProf, margin, toast]);

  const loading = trips.loading || clients.loading || vendors.loading || fleet.loading || staff.loading || expenses.loading || payroll.loading || payments.loading;

  return <>
    <PageHeader eyebrow="Management" title="Reports & documents" sub="20 printable reports built from the same canonical formulas as the ledger."
      actions={<>
        <button className="btn" onClick={async () => { try { await downloadExcel(); toast('Full Excel workbook downloaded', 'success'); } catch (e) { toast(String(e), 'error'); } }}><Icon name="download" /> Full Excel</button>
        <button className="btn" onClick={() => toast('Choose a report card to print', 'info')}><Icon name="file" /> Print</button>
      </>} />

    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      <StatCard label="Billed revenue" value={money(totRev)} icon="trendUp" tone="brand" />
      <StatCard label="Net profit" value={money(totProf)} icon="gauge" tone="success" />
      <StatCard label="Overall margin" value={`${margin.toFixed(1)}%`} icon="activity" tone="info" />
      <StatCard label="Reports" value={reports.length} icon="file" tone="purple" />
    </div>

    <Card title="Report filters" desc="Applied to invoices, ledgers and printable reports">
      <div className="row wrap" style={{ gap: 12 }}>
        <input type="month" className="input" style={{ width: 170 }} value={month} onChange={e => setMonth(e.target.value)} />
        <select className="select" style={{ width: 220 }} value={selClient} onChange={e => setSelClient(e.target.value)}><option value="">Select client…</option>{C.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}</select>
        <select className="select" style={{ width: 220 }} value={selVendor} onChange={e => setSelVendor(e.target.value)}><option value="">Select vendor…</option>{V.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}</select>
        <Badge tone="info">{periodTrips.length} trips in {month}</Badge>
      </div>
    </Card>

    {loading ? <TableSkeleton rows={10} /> : SECTIONS.map(sec => {
      const items = reports.filter(r => r.section === sec);
      return <div key={sec} style={{ marginTop: 18 }}>
        <h3 style={{ fontSize: 14, margin: '0 0 10px' }}>{sec}</h3>
        <div className="connector-grid">{items.map(r => <button key={r.id} className="card report-card" onClick={r.run} style={{ textAlign: 'left', cursor: 'pointer' }}>
          <div className="row" style={{ gap: 10, marginBottom: 8 }}><Icon name={r.icon as any} style={{ color: 'var(--brand)' }} /><strong>{r.title}</strong></div>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>{r.desc}</p>
        </button>)}</div>
      </div>;
    })}
    {!loading && reports.length === 0 && <EmptyState icon="file" title="No reports" />}
  </>;
}
