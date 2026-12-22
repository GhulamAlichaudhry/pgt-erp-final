import { useMemo, useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync, useDebounced } from '../lib/hooks';
import { dateLabel, money, statusTone } from '../lib/format';
import {
  BILLED_STATUSES, PROVINCES, TRIP_STATUSES, tripMarginPct, isLowMarginTrip,
  computeTripProfit,
} from '../lib/formulas';
import { Badge, Card, EmptyState, Modal, PageHeader, TableSkeleton, useToast } from '../components/ui';
import { TripFormModal } from '../components/TripFormModal';
import { Icon } from '../components/Icon';

const PER_PAGE = 15;
const CSV_COLS = [
  'id', 'date', 'vehicle', 'vtype', 'client', 'broker', 'builty', 'bl', 'product', 'route', 'province',
  'weight', 'freightMode', 'cRate', 'cFreight', 'vFreightMode', 'vRate', 'vFreight',
  'munshiyana', 'localShift', 'clientHalting', 'vendorHalting', 'weightStationCharges',
  'vendorWeightStation', 'gstAmount', 'incomeTax', 'gstDeduction', 'invoiceTotal', 'profit', 'status',
];

function downloadCsv(rows: Row[], filename = 'pgt-trips') {
  if (!rows.length) return;
  const csv = [CSV_COLS.join(','), ...rows.map(r => CSV_COLS.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  URL.revokeObjectURL(url);
}

export function Trips() {
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 300);
  const [status, setStatus] = useState('');
  const [client, setClient] = useState('');
  const [province, setProvince] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<Row | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editTrip, setEditTrip] = useState<Row | null>(null);
  const [binOpen, setBinOpen] = useState(false);
  const toast = useToast();

  const filters = useMemo(() => ({
    q: debounced || undefined, status: status || undefined, client: client || undefined,
    province: province || undefined, from: from || undefined, to: to || undefined,
  }), [debounced, status, client, province, from, to]);

  const { data, loading, error, reload } = useAsync(
    () => api.trips({ ...filters, limit: PER_PAGE, offset: page * PER_PAGE }),
    [filters, page],
  );
  const allFiltered = useAsync(() => api.trips({ ...filters, all: true }), [filters]);
  const clients = useAsync(() => api.clients(), []);
  const recycle = useAsync(() => binOpen ? api.recycleTrips() : Promise.resolve([]), [binOpen]);
  const rows = data?.data || [];
  const total = data?.total || 0;
  const full = allFiltered.data?.data || [];
  const summary = useMemo(() => {
    const billed = full.filter(t => BILLED_STATUSES.includes(t.status));
    return {
      revenue: billed.reduce((s, t) => s + Number(t.cFreight || 0), 0),
      profit: billed.reduce((s, t) => s + Number(t.profit || 0), 0),
      transit: full.filter(t => t.status === 'In Transit').length,
      paid: full.filter(t => t.status === 'Paid').length,
    };
  }, [full]);

  const resetFilters = () => { setQ(''); setStatus(''); setClient(''); setProvince(''); setFrom(''); setTo(''); setPage(0); };

  const changeStatus = async (id: number, next: string) => {
    try {
      await api.tripStatus(String(id), next);
      setDetail(d => d ? { ...d, status: next } : d);
      toast(`Trip #${id} → ${next}`, 'success');
      reload(); allFiltered.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Update failed', 'error'); }
  };

  return (
    <>
      <PageHeader eyebrow="Operations" title="Trip log book" sub="Search, filter, calculate and manage every movement."
        actions={<>
          <button className="btn" onClick={() => downloadCsv(full, 'pgt-log-book')}><Icon name="download" /> Export CSV</button>
          <button className="btn" onClick={() => setBinOpen(true)}><Icon name="trash" size={15} /> Recycle bin</button>
          <button className="btn btn-primary" onClick={() => { setEditTrip(null); setShowForm(true); }}><Icon name="plus" /> New trip</button>
        </>} />

      <div className="grid grid-5" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="stat-label">Trips</div><div className="stat-value">{total}</div></div>
        <div className="card stat"><div className="stat-label">Billed revenue</div><div className="stat-value number">{money(summary.revenue)}</div></div>
        <div className="card stat"><div className="stat-label">Net profit</div><div className="stat-value number" style={{ color: summary.profit >= 0 ? 'var(--success)' : 'var(--danger)' }}>{money(summary.profit)}</div></div>
        <div className="card stat"><div className="stat-label">In transit</div><div className="stat-value">{summary.transit}</div></div>
        <div className="card stat"><div className="stat-label">Paid</div><div className="stat-value">{summary.paid}</div></div>
      </div>

      <Card tight>
        <div className="card-head" style={{ flexWrap: 'wrap' }}>
          <div className="row wrap" style={{ gap: 8 }}>
            <div style={{ position: 'relative', minWidth: 220 }}>
              <Icon name="search" size={15} style={{ position: 'absolute', left: 11, top: 10, color: 'var(--text-3)' }} />
              <input className="input" style={{ paddingLeft: 34 }} placeholder="Client, route, builty, vehicle…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} />
            </div>
            <select className="select" style={{ width: 160 }} value={client} onChange={e => { setClient(e.target.value); setPage(0); }}><option value="">All clients</option>{clients.data?.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}</select>
            <select className="select" style={{ width: 135 }} value={province} onChange={e => { setProvince(e.target.value); setPage(0); }}><option value="">All provinces</option>{PROVINCES.map(p => <option key={p}>{p}</option>)}</select>
            <input type="date" className="input" style={{ width: 145 }} value={from} onChange={e => { setFrom(e.target.value); setPage(0); }} title="From date" />
            <input type="date" className="input" style={{ width: 145 }} value={to} onChange={e => { setTo(e.target.value); setPage(0); }} title="To date" />
          </div>
          <button className="btn btn-sm" onClick={resetFilters}>Clear</button>
        </div>
        <div className="card-head" style={{ paddingTop: 0 }}>
          <div className="tabbar">
            <button className={!status ? 'active' : ''} onClick={() => { setStatus(''); setPage(0); }}>All</button>
            {TRIP_STATUSES.map(s => <button key={s} className={status === s ? 'active' : ''} onClick={() => { setStatus(s); setPage(0); }}>{s}</button>)}
          </div>
          <span className="subtle" style={{ fontSize: 12 }}>{total} trip{total === 1 ? '' : 's'}</span>
        </div>

        {error ? <EmptyState icon="alert" title="Could not load trips" text={error} action={<button className="btn" onClick={reload}>Retry</button>} />
          : loading ? <TableSkeleton rows={9} />
          : rows.length === 0 ? <EmptyState icon="trips" title="No trips match" text="Try different filters or create a new trip." />
          : <div className="table-wrap"><table>
            <thead><tr><th>#</th><th>Date</th><th>Vehicle</th><th>Client</th><th>Broker</th><th>Builty</th><th>Product</th><th>Route</th><th>Province</th><th className="right">Wt (T)</th><th className="right">Client freight</th><th className="right">Vendor freight</th><th className="right">Munshiyana</th><th className="right">Profit</th><th>Status</th><th></th></tr></thead>
            <tbody>{rows.map(t => <tr key={t.id} onClick={() => setDetail(t)} style={{ cursor: 'pointer' }}>
              <td className="mono muted" style={{ fontSize: 11 }}>{t.id}</td>
              <td className="muted">{dateLabel(t.date)}</td>
              <td className="mono" style={{ fontWeight: 700 }}>{t.vehicle || '—'}</td>
              <td><strong>{t.client || '—'}</strong></td>
              <td className="muted">{t.broker || '—'}</td>
              <td className="mono muted" style={{ fontSize: 11 }}>{t.builty || '—'}</td>
              <td className="muted">{t.product || '—'}</td>
              <td className="muted">{t.route || '—'}</td>
              <td><Badge>{t.province || 'Punjab'}</Badge></td>
              <td className="right number muted">{t.weight || '—'}</td>
              <td className="right number">
                <strong>{money(t.cFreight)}</strong>
                <div className="subtle" style={{ fontSize: 10 }}>{t.freightMode === 'perTon' ? `${Number(t.cRate || 0).toLocaleString()}/T` : 'Lump Sum'}</div>
              </td>
              <td className="right number muted">{money(t.vFreight)}</td>
              <td className="right number muted">{money(t.munshiyana)}</td>
              <td className="right number" style={{ color: Number(t.profit) < 0 ? 'var(--danger)' : 'var(--success)' }}>
                <strong>{money(t.profit)}</strong>
                {isLowMarginTrip(t) && <div style={{ fontSize: 10, color: 'var(--warning)', fontWeight: 700 }}>⚠ {tripMarginPct(t).toFixed(0)}%</div>}
              </td>
              <td onClick={e => e.stopPropagation()}>
                <select className="select" style={{ height: 28, fontSize: 11, padding: '2px 6px' }} value={t.status} onChange={e => changeStatus(Number(t.id), e.target.value)}>
                  {TRIP_STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
              </td>
              <td><button className="icon-btn" onClick={e => { e.stopPropagation(); setDetail(t); }} aria-label="Open"><Icon name="eye" size={16} /></button></td>
            </tr>)}</tbody>
          </table></div>}

        <div className="card-foot row between">
          <span className="row" style={{ gap: 18 }}>
            <span>Page {page + 1} · showing {rows.length} of {total}</span>
            <span className="muted">Revenue: <strong className="number">{money(full.reduce((s, t) => s + Number(t.cFreight || 0), 0))}</strong></span>
            <span className="muted">Profit: <strong className="number" style={{ color: 'var(--success)' }}>{money(full.reduce((s, t) => s + Number(t.profit || 0), 0))}</strong></span>
          </span>
          <div className="row"><button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button><button className="btn btn-sm" disabled={(page + 1) * PER_PAGE >= total} onClick={() => setPage(p => p + 1)}>Next</button></div>
        </div>
      </Card>

      {detail && <>
        <div className="drawer-backdrop" onClick={() => setDetail(null)} />
        <aside className="drawer">
          <div className="drawer-head">
            <div><div className="eyebrow">TRIP #{detail.id}</div><h2 style={{ fontSize: 19 }}>{detail.client} · {detail.route || 'No route'}</h2></div>
            <button className="icon-btn" onClick={() => setDetail(null)}><Icon name="x" /></button>
          </div>
          <div style={{ padding: 22 }}>
            <div className="row wrap" style={{ gap: 8, marginBottom: 20 }}>
              <Badge tone={statusTone(detail.status)} dot>{detail.status}</Badge>
              <Badge tone="brand">{detail.vtype}</Badge>
              <Badge>{detail.province}</Badge>
              {detail.isGSTInvoice && <Badge tone="info">GST {detail.gstPct}%</Badge>}
            </div>
            <div className="grid grid-2" style={{ marginBottom: 20 }}>
              {[['Date', dateLabel(detail.date)], ['Builty / BL', `${detail.builty || '—'} / ${detail.bl || '—'}`],
                ['Broker', detail.broker], ['Vehicle', detail.vehicle], ['Product', detail.product],
                ['Weight', detail.weight], ['Driver', detail.driverName || '—'], ['Freight mode', detail.freightMode === 'perTon' ? `Per ton (${detail.cRate})` : 'Lump sum']].map(([k, v]) => (
                <div key={String(k)}><div className="subtle" style={{ fontSize: 11 }}>{k}</div><strong>{v || '—'}</strong></div>
              ))}
            </div>
            <div className="stat-label" style={{ marginBottom: 9 }}>Canonical charge breakdown</div>
            <div className="stack" style={{ gap: 8 }}>
              {[['Client freight', detail.cFreight], ['Client halting', detail.clientHalting],
                ['Weight station (client)', detail.weightStationCharges], ['Vendor freight', detail.vFreight],
                ['Vendor halting', detail.vendorHalting], ['Weight station (vendor)', detail.vendorWeightStation],
                ['Munshiyana (+)', detail.munshiyana], ['Local / shift (pass-through)', detail.localShift],
                ['Profit (computed)', computeTripProfit({ cFr: detail.cFreight, wsc: detail.weightStationCharges, ch: detail.clientHalting, vFr: detail.vFreight, mu: detail.munshiyana, vh: detail.vendorHalting, vwsc: detail.vendorWeightStation })],
              ].map(([label, value]) => (
                <div key={String(label)} className="row between" style={{ paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                  <span className="muted">{label}</span>
                  <strong className="number" style={{ color: String(label).startsWith('Profit') ? (Number(value) < 0 ? 'var(--danger)' : 'var(--success)') : undefined }}>{money(value)}</strong>
                </div>
              ))}
            </div>
            {detail.isGSTInvoice && <div className="note" style={{ marginTop: 14 }}>
              GST {detail.gstPct}%: +{money(detail.gstAmount)} · Income tax 6%: −{money(detail.incomeTax)} · GST deduction: −{money(detail.gstDeduction)} · Net receivable: <strong>{money(detail.invoiceTotal)}</strong>
            </div>}
            <div style={{ marginTop: 24 }}><div className="stat-label" style={{ marginBottom: 9 }}>Change status</div>
              <div className="row wrap">{TRIP_STATUSES.map(s => <button key={s} className={`chip${detail.status === s ? ' active' : ''}`} onClick={() => changeStatus(detail.id, s)}>{s}</button>)}</div>
            </div>
            <div className="row wrap" style={{ gap: 8, marginTop: 24 }}>
              <button className="btn btn-sm" onClick={() => { setEditTrip(detail); setDetail(null); setShowForm(true); }}><Icon name="edit" size={15} /> Edit trip</button>
              <button className="btn btn-danger btn-sm" onClick={async () => {
                if (!window.confirm(`Delete trip #${detail.id}? It will move to the recycle bin.`)) return;
                try { await api.deleteTrip(String(detail.id)); toast('Trip moved to recycle bin', 'success'); setDetail(null); reload(); allFiltered.reload(); }
                catch (e) { toast(e instanceof Error ? e.message : 'Delete failed', 'error'); }
              }}><Icon name="trash" size={15} /> Delete trip</button>
            </div>
          </div>
        </aside>
      </>}

      <Modal open={binOpen} onClose={() => setBinOpen(false)} title="Recycle bin — deleted trips" footer={<button className="btn" onClick={() => setBinOpen(false)}>Close</button>}>
        {recycle.loading ? <TableSkeleton rows={4} /> : recycle.data?.length ? <div className="table-wrap"><table>
          <thead><tr><th>Orig ID</th><th>Date</th><th>Vehicle</th><th>Client</th><th className="right">Freight</th><th>Actions</th></tr></thead>
          <tbody>{recycle.data.map(item => <tr key={item.id}>
            <td>#{item.tripId || item.originalId || item.id}</td><td>{dateLabel(item.date)}</td>
            <td>{item.vehicle}</td><td>{item.client}</td><td className="right number">{money(item.cFreight)}</td>
            <td><div className="row-actions">
              <button className="btn btn-sm" onClick={async () => { try { await api.restoreTrip(String(item.id)); toast('Trip restored', 'success'); recycle.reload(); reload(); } catch (e) { toast(String(e), 'error'); } }}>Restore</button>
              <button className="btn btn-danger btn-sm" onClick={async () => { if (!window.confirm('Permanently delete?')) return; try { await api.wipeDeletedTrip(String(item.id)); toast('Permanently deleted', 'success'); recycle.reload(); } catch (e) { toast(String(e), 'error'); } }}>Wipe</button>
            </div></td>
          </tr>)}</tbody>
        </table></div> : <EmptyState icon="trash" title="Recycle bin is empty" text="Deleted trips can be restored from here." />}
      </Modal>

      <TripFormModal open={showForm} init={editTrip} onClose={() => { setShowForm(false); setEditTrip(null); }} onSaved={() => { reload(); allFiltered.reload(); }} />
    </>
  );
}
