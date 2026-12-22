import { useMemo, useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync, useDebounced } from '../lib/hooks';
import { dateLabel, money } from '../lib/format';
import { FLEET_STATUSES, BASE_VTYPES, buildVehicleScorecard } from '../lib/formulas';
import { Badge, Card, EmptyState, Modal, PageHeader, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

export function FleetPage() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 250);
  const [status, setStatus] = useState('');
  const [view, setView] = useState<'fleet' | 'scorecard'>('fleet');
  const [edit, setEdit] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Row>({});
  const [busy, setBusy] = useState(false);

  const fleet = useAsync(() => api.fleet(), []);
  const trips = useAsync(() => api.trips({ all: true }).then(r => r.data || []), []);
  const vendors = useAsync(() => api.vendors(), []);
  const alerts = useAsync(() => api.fleetAlerts(), []);

  const rows = fleet.data || [];
  const filtered = rows.filter(v => (!status || v.status === status) && (!debounced || `${v.reg} ${v.type} ${v.owner}`.toLowerCase().includes(debounced.toLowerCase())));
  const scorecard = useMemo(() => buildVehicleScorecard(rows, trips.data || []), [rows, trips.data]);
  const stats = {
    trip: rows.filter(v => v.status === 'On Trip').length,
    avail: rows.filter(v => v.status === 'Available').length,
    maint: rows.filter(v => v.status === 'Maintenance').length,
  };

  const openForm = (row?: Row) => {
    setEdit(row || null);
    setForm(row ? { ...row } : { reg: '', type: '40 Ft Container', owner: 'Owner Driver', status: 'Available', ins: '', yr: '', notes: '' });
    setOpen(true);
  };

  const save = async () => {
    if (!String(form.reg || '').trim()) { toast('Registration is required', 'error'); return; }
    setBusy(true);
    try {
      await api.saveVehicle({ ...form, yr: form.yr ? Number(form.yr) : null }, edit ? String(edit.id) : undefined);
      toast('Vehicle saved', 'success'); setOpen(false); fleet.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save vehicle', 'error'); }
    finally { setBusy(false); }
  };

  const remove = async (row: Row) => {
    if (!window.confirm(`Delete vehicle ${row.reg}?`)) return;
    try { await api.deleteVehicle(String(row.id)); toast('Vehicle deleted', 'success'); fleet.reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Delete failed', 'error'); }
  };

  return <>
    <PageHeader eyebrow="Operations" title="Fleet management" sub="Vehicles, ownership, insurance expiry and utilization scorecards."
      actions={<>
        <div className="tabbar"><button className={view === 'fleet' ? 'active' : ''} onClick={() => setView('fleet')}>Vehicles</button><button className={view === 'scorecard' ? 'active' : ''} onClick={() => setView('scorecard')}>Scorecard</button></div>
        <button className="btn btn-primary" onClick={() => openForm()}><Icon name="plus" /> Add vehicle</button>
      </>} />

    {alerts.data?.length ? <div className="note" style={{ marginBottom: 16 }}>
      <strong>Insurance alerts:</strong> {alerts.data.map((a: any, i: number) => <span key={i}> {a.reg || a.vehicle} ({a.ins || a.days}) </span>)}
    </div> : null}

    <div className="grid grid-5" style={{ marginBottom: 16 }}>
      <div className="card stat"><div className="stat-label">Total</div><div className="stat-value">{rows.length}</div></div>
      <div className="card stat"><div className="stat-label">On trip</div><div className="stat-value">{stats.trip}</div></div>
      <div className="card stat"><div className="stat-label">Available</div><div className="stat-value">{stats.avail}</div></div>
      <div className="card stat"><div className="stat-label">Maintenance</div><div className="stat-value">{stats.maint}</div></div>
      <div className="card stat"><div className="stat-label">Utilization</div><div className="stat-value">{rows.length ? Math.round((stats.trip / rows.length) * 100) : 0}%</div></div>
    </div>

    {view === 'scorecard' ? <Card title="Vehicle scorecard" desc="Trips, revenue, profit, margin and insurance days" tight>
      {scorecard.length ? <div className="table-wrap"><table>
        <thead><tr><th>Registration</th><th>Type</th><th className="right">Trips</th><th className="right">Revenue</th><th className="right">Profit</th><th className="right">Avg profit</th><th className="right">Margin</th><th className="right">On-time</th><th className="right">Insurance</th></tr></thead>
        <tbody>{scorecard.map(v => <tr key={v.id}>
          <td><strong className="mono">{v.reg}</strong></td><td className="muted">{v.type}</td>
          <td className="right number">{v.trips}</td><td className="right number">{money(v.rev)}</td>
          <td className="right number" style={{ color: v.prof >= 0 ? 'var(--success)' : 'var(--danger)' }}>{money(v.prof)}</td>
          <td className="right number muted">{money(v.avgProfit)}</td>
          <td className="right number">{v.margin.toFixed(1)}%</td>
          <td className="right number">{v.onTimePct.toFixed(0)}%</td>
          <td className="right number" style={{ color: v.insDays != null && v.insDays < 60 ? 'var(--danger)' : undefined }}>{v.insDays == null ? '—' : `${v.insDays}d`}</td>
        </tr>)}</tbody>
      </table></div> : <EmptyState icon="fleet" title="No vehicles" />}
    </Card> : <Card tight>
      <div className="card-head">
        <div style={{ position: 'relative', minWidth: 220, flex: 1, maxWidth: 360 }}>
          <Icon name="search" size={15} style={{ position: 'absolute', left: 11, top: 10, color: 'var(--text-3)' }} />
          <input className="input" style={{ paddingLeft: 34 }} placeholder="Search registration, type, owner…" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className="tabbar"><button className={!status ? 'active' : ''} onClick={() => setStatus('')}>All</button>{FLEET_STATUSES.map(s => <button key={s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>{s}</button>)}</div>
      </div>
      {fleet.loading ? <TableSkeleton rows={8} /> : filtered.length === 0 ? <EmptyState icon="fleet" title="No vehicles match" />
        : <div className="table-wrap"><table>
          <thead><tr><th>Registration</th><th>Type</th><th>Owner</th><th>Broker</th><th>Year</th><th>Insurance</th><th>Status</th><th></th></tr></thead>
          <tbody>{filtered.map(v => <tr key={v.id}>
            <td><strong className="mono">{v.reg}</strong></td>
            <td>{v.type || '—'}</td><td className="muted">{v.owner || '—'}</td>
            <td className="muted">{v.broker || vendors.data?.find(x => x.id === v.brokerId)?.name || '—'}</td>
            <td className="muted">{v.yr || '—'}</td>
            <td className="muted" style={{ color: v.ins && new Date(v.ins).getTime() - Date.now() < 60 * 864e5 ? 'var(--danger)' : undefined }}>{v.ins ? dateLabel(v.ins) : '—'}</td>
            <td><Badge tone={v.status === 'Available' ? 'success' : v.status === 'On Trip' ? 'warning' : v.status === 'Maintenance' ? 'danger' : 'neutral'} dot>{v.status}</Badge></td>
            <td><div className="row-actions">
              <button className="icon-btn" onClick={() => openForm(v)} title="Edit"><Icon name="edit" size={15} /></button>
              <button className="icon-btn" onClick={() => remove(v)} title="Delete"><Icon name="trash" size={15} /></button>
            </div></td>
          </tr>)}</tbody>
        </table></div>}
    </Card>}

    <Modal open={open} onClose={() => setOpen(false)} title={edit ? `Edit ${edit.reg}` : 'Add vehicle'}
      footer={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>Save</button></>}>
      <div className="form-grid">
        <div className="field"><label>Registration *</label><input className="input" value={form.reg || ''} onChange={e => setForm({ ...form, reg: e.target.value })} /></div>
        <div className="field"><label>Type</label><select className="select" value={form.type || ''} onChange={e => setForm({ ...form, type: e.target.value })}>{[...new Set([...BASE_VTYPES, ...(form.type ? [form.type] : [])])].map(t => <option key={t}>{t}</option>)}</select></div>
        <div className="field"><label>Owner</label><input className="input" value={form.owner || ''} onChange={e => setForm({ ...form, owner: e.target.value })} /></div>
        <div className="field"><label>Status</label><select className="select" value={form.status || 'Available'} onChange={e => setForm({ ...form, status: e.target.value })}>{FLEET_STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
        <div className="field"><label>Broker</label><select className="select" value={form.broker || ''} onChange={e => setForm({ ...form, broker: e.target.value || null })}><option value="">—</option>{vendors.data?.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}</select></div>
        <div className="field"><label>Year</label><input type="number" className="input" value={form.yr ?? ''} onChange={e => setForm({ ...form, yr: e.target.value })} /></div>
        <div className="field"><label>Insurance expiry</label><input type="date" className="input" value={form.ins || ''} onChange={e => setForm({ ...form, ins: e.target.value })} /></div>
        <div className="field"><label>Notes</label><input className="input" value={form.notes || ''} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
      </div>
    </Modal>
  </>;
}
