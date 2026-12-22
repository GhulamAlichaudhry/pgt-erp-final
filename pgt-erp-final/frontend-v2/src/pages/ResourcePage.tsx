import { useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync, useDebounced } from '../lib/hooks';
import { dateLabel, money, statusTone } from '../lib/format';
import { Badge, Card, EmptyState, PageHeader, TableSkeleton, StatCard } from '../components/ui';
import { Icon } from '../components/Icon';

type Kind = 'clients' | 'vendors' | 'fleet' | 'invoices' | 'reports' | 'audit';

type Col = { key: string; label: string; render?: (r: Row) => React.ReactNode; right?: boolean };

const configs: Record<Exclude<Kind, 'reports'>, { title: string; sub: string; eyebrow: string; icon: any; load: () => Promise<Row[]>; cols: Col[] }> = {
  clients: {
    title: 'Clients', eyebrow: 'Parties', sub: 'Customer master records and contact details.', icon: 'clients',
    load: api.clients,
    cols: [
      { key: 'name', label: 'Name', render: r => <strong>{r.name}</strong> },
      { key: 'contact', label: 'Contact', render: r => r.contactPerson || r.email || '—' },
      { key: 'phone', label: 'Phone', render: r => <span className="mono">{r.phone || '—'}</span> },
      { key: 'city', label: 'City', render: r => r.city || '—' },
      { key: 'balance', label: 'Balance', right: true, render: r => <span className="number">{money(r.balance)}</span> },
      { key: 'isActive', label: 'Status', render: r => <Badge tone={r.isActive ? 'success' : 'danger'} dot>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
    ],
  },
  vendors: {
    title: 'Vendors', eyebrow: 'Parties', sub: 'Brokers and transport partners.', icon: 'vendors',
    load: api.vendors,
    cols: [
      { key: 'name', label: 'Name', render: r => <strong>{r.name}</strong> },
      { key: 'contact', label: 'Contact', render: r => r.contactPerson || r.email || '—' },
      { key: 'phone', label: 'Phone', render: r => <span className="mono">{r.phone || '—'}</span> },
      { key: 'city', label: 'City', render: r => r.city || '—' },
      { key: 'balance', label: 'Balance', right: true, render: r => <span className="number">{money(r.balance)}</span> },
      { key: 'isActive', label: 'Status', render: r => <Badge tone={r.isActive ? 'success' : 'danger'} dot>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
    ],
  },
  fleet: {
    title: 'Fleet', eyebrow: 'Operations', sub: 'Vehicles, ownership and availability.', icon: 'fleet',
    load: api.fleet,
    cols: [
      { key: 'reg', label: 'Registration', render: r => <strong className="mono">{r.reg}</strong> },
      { key: 'type', label: 'Type', render: r => r.type || '—' },
      { key: 'owner', label: 'Owner', render: r => r.owner || '—' },
      { key: 'insurance', label: 'Insurance', render: r => r.insuranceExpiry ? dateLabel(r.insuranceExpiry) : '—' },
      { key: 'status', label: 'Status', render: r => <Badge tone={statusTone(r.status)} dot>{r.status || '—'}</Badge> },
    ],
  },
  invoices: {
    title: 'E-invoicing', eyebrow: 'Finance', sub: 'FBR digital invoices and their submission status.', icon: 'receipt',
    load: api.invoices,
    cols: [
      { key: 'number', label: 'Invoice', render: r => <strong className="mono">{r.invoiceNumber || r.number || `#${r.id}`}</strong> },
      { key: 'date', label: 'Date', render: r => dateLabel(r.date || r.createdAt) },
      { key: 'buyer', label: 'Buyer', render: r => r.buyerName || r.clientName || '—' },
      { key: 'total', label: 'Total', right: true, render: r => <span className="number">{money(r.totalAmount ?? r.invoiceTotal ?? r.totalInvoice)}</span> },
      { key: 'status', label: 'Status', render: r => <Badge tone={statusTone(r.status)} dot>{r.status || '—'}</Badge> },
    ],
  },
  audit: {
    title: 'Audit trail', eyebrow: 'Governance', sub: 'Immutable record of who changed what, and when.', icon: 'audit',
    load: () => api.audit().then(r => r.data || []),
    cols: [
      { key: 'at', label: 'When', render: r => dateLabel(r.createdAt) },
      { key: 'actor', label: 'User', render: r => r.actorName || r.userName || r.actor || '—' },
      { key: 'action', label: 'Action', render: r => <strong>{r.action || '—'}</strong> },
      { key: 'entity', label: 'Entity', render: r => `${r.entity || r.entityType || ''} ${r.entityId || ''}`.trim() || '—' },
      { key: 'details', label: 'Details', render: r => <span className="muted" style={{ fontSize: 12 }}>{String(r.details || r.description || '').slice(0, 90)}</span> },
    ],
  },
};

function ReportsView() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const pnl = useAsync(() => api.pnl(month), [month]);
  const overview = useAsync(() => api.overview(), []);
  const d = pnl.data;

  return <>
    <PageHeader eyebrow="Finance" title="Reports" sub="Profit & loss and portfolio aggregates straight from the ledger."
      actions={<input type="month" className="input" style={{ width: 180 }} value={month} onChange={e => setMonth(e.target.value)} />} />
    <div className="grid grid-4" style={{ marginBottom: 18 }}>
      <StatCard label="Revenue" value={money(d?.revenue)} icon="trendUp" tone="brand" />
      <StatCard label="Vendor cost" value={money(d?.vendorCost)} icon="vendors" tone="info" />
      <StatCard label="Net profit" value={money(d?.netProfit)} icon="gauge" tone="success" />
      <StatCard label="Trips" value={d?.tripCount ?? '—'} icon="trips" tone="purple" />
    </div>
    <div className="grid grid-2">
      <Card title="Profit & loss" desc={month} tight>
        {pnl.loading ? <TableSkeleton rows={6} /> : <div className="table-wrap"><table><tbody>
          {[['Revenue', d?.revenue], ['Vendor cost', d?.vendorCost], ['Munshiyana', d?.munshiyana], ['Local shift', d?.localShift], ['Net profit', d?.netProfit]].map(([k, v]) => (
            <tr key={String(k)}><td>{k}</td><td className="right number"><strong>{money(v)}</strong></td></tr>
          ))}
        </tbody></table></div>}
      </Card>
      <Card title="Portfolio snapshot" desc="All-time aggregates" tight>
        {overview.loading ? <TableSkeleton rows={6} /> : <div className="table-wrap"><table><tbody>
          {[['Total trips', overview.data?.tripCount], ['In transit', overview.data?.liveTrips], ['Receivables', overview.data?.totalReceivables], ['Payables', overview.data?.totalPayables], ['Low-margin trips', overview.data?.lowMarginCount]].map(([k, v]) => (
            <tr key={String(k)}><td>{k}</td><td className="right number"><strong>{typeof v === 'number' && String(k).includes('Receiv') || String(k).includes('Pay') ? money(v) : v ?? '—'}</strong></td></tr>
          ))}
        </tbody></table></div>}
      </Card>
    </div>
  </>;
}

export function ResourcePage({ kind }: { kind: Kind }) {
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 250);
  const [detail, setDetail] = useState<Row | null>(null);
  if (kind === 'reports') return <ReportsView />;

  const cfg = configs[kind];
  const { data, loading, error, reload } = useAsync(cfg.load, [kind]);
  const rows = (data || []).filter(r => !debounced || Object.values(r).some(v => String(v ?? '').toLowerCase().includes(debounced.toLowerCase())));

  return <>
    <PageHeader eyebrow={cfg.eyebrow} title={cfg.title} sub={cfg.sub}
      actions={<button className="btn" onClick={reload}><Icon name="refresh" /> Refresh</button>} />
    <Card tight>
      <div className="card-head">
        <div style={{ position: 'relative', minWidth: 260, maxWidth: 400, flex: 1 }}>
          <Icon name="search" size={15} style={{ position: 'absolute', left: 11, top: 10, color: 'var(--text-3)' }} />
          <input className="input" style={{ paddingLeft: 34 }} placeholder={`Search ${cfg.title.toLowerCase()}…`} value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <span className="subtle" style={{ fontSize: 12 }}>{rows.length} records</span>
      </div>
      {error ? <EmptyState icon="alert" title="Could not load data" text={error} action={<button className="btn" onClick={reload}>Retry</button>} />
        : loading ? <TableSkeleton rows={8} />
        : rows.length === 0 ? <EmptyState icon={cfg.icon} title={`No ${cfg.title.toLowerCase()} found`} text="Try a different search." />
        : <div className="table-wrap"><table>
          <thead><tr>{cfg.cols.map(c => <th key={c.key} className={c.right ? 'right' : ''}>{c.label}</th>)}<th></th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={r.id ?? i} onClick={() => setDetail(r)} style={{ cursor: 'pointer' }}>
            {cfg.cols.map(c => <td key={c.key} className={c.right ? 'right' : ''}>{c.render ? c.render(r) : String(r[c.key] ?? '—')}</td>)}
            <td><button className="icon-btn" onClick={e => { e.stopPropagation(); setDetail(r); }}><Icon name="eye" size={16} /></button></td>
          </tr>)}</tbody>
        </table></div>}
    </Card>
    {detail && <>
      <div className="drawer-backdrop" onClick={() => setDetail(null)} />
      <aside className="drawer">
        <div className="drawer-head"><div><div className="eyebrow">RECORD DETAIL</div><h2 style={{ fontSize: 19 }}>{detail.name || detail.reg || detail.invoiceNumber || `#${detail.id}`}</h2></div>
          <button className="icon-btn" onClick={() => setDetail(null)}><Icon name="x" /></button></div>
        <div style={{ padding: 22 }}>
          {Object.entries(detail).filter(([k]) => !k.startsWith('_') && typeof detail[k] !== 'object').map(([k, v]) => (
            <div key={k} className="row between" style={{ padding: '9px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
              <span className="muted">{k}</span><strong style={{ textAlign: 'right', maxWidth: '62%', wordBreak: 'break-word' }}>{String(v ?? '—')}</strong>
            </div>
          ))}
        </div>
      </aside>
    </>}
  </>;
}
