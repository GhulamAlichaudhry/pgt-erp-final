import { useMemo, useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync, useDebounced } from '../lib/hooks';
import { dateLabel, money } from '../lib/format';
import {
  buildClientLedger, buildVendorLedger, buildClientCreditHeat,
  buildWhatsAppReminder, BILLED_STATUSES, computeClientBalance, computeVendorBalance,
} from '../lib/formulas';
import { Badge, Card, EmptyState, Modal, PageHeader, StatCard, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

type Kind = 'clients' | 'vendors';
const BAND_TONE: Record<string, string> = { clear: 'success', ok: 'success', watch: 'warning', late: 'danger', critical: 'danger' };

function csvDownload(rows: Row[], filename: string) {
  const cols = Object.keys(rows[0] || {}).filter(k => typeof rows[0][k] !== 'object');
  const csv = [cols.join(','), ...rows.map(r => cols.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export function PartyPage({ kind }: { kind: Kind }) {
  const isClient = kind === 'clients';
  const toast = useToast();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 250);
  const [view, setView] = useState<'list' | 'heat'>('list');
  const [detail, setDetail] = useState<Row | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [edit, setEdit] = useState<Row | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState<Row>({ amount: '', date: new Date().toISOString().slice(0, 10), method: 'Online Transfer', bank: '', ref: '' });
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Row>({});

  const parties = useAsync(() => (isClient ? api.clients() : api.vendors()), [kind]);
  const trips = useAsync(() => api.trips({ all: true }).then(r => r.data || []), [kind]);
  const payments = useAsync(() => api.payments(), [kind]);
  const banks = useAsync(() => api.banks(), [kind]);

  const allRows = parties.data || [];
  const allTrips = trips.data || [];
  const allPayments = payments.data || [];

  // Live balances from canonical formulas (same as backend syncBalances)
  const live = useMemo<Row[]>(() => allRows.map((p: Row) => ({
    ...p,
    balance: isClient
      ? computeClientBalance(p, allTrips, allPayments)
      : computeVendorBalance(p, allTrips, allPayments),
  })), [allRows, allTrips, allPayments, isClient]);

  const heat = useMemo(() => isClient ? buildClientCreditHeat(live, allTrips) : [], [live, allTrips, isClient]);
  const filtered = live.filter(r => !debounced || Object.values(r).some(v => String(v ?? '').toLowerCase().includes(debounced.toLowerCase())));
  const total = live.reduce((s, p) => s + Number(p.balance || 0), 0);

  const ledger = useMemo(() => detail ? (isClient
    ? buildClientLedger(detail, allTrips, allPayments)
    : buildVendorLedger(detail, allTrips, allPayments)) : [], [detail, allTrips, allPayments, isClient]);

  const openForm = (row?: Row) => {
    setEdit(row || null);
    setForm(row ? { ...row } : {
      name: '', contact: '', phone: '', email: '', address: '', creditDays: 30, ob: 0, isActive: true,
      ...(isClient ? { isGSTClient: false, gstPct: '16', gstDeduct20: false, ntnCnic: '', buyerRegistrationType: '', buyerProvince: '' } : { bank: '', type: 'broker' }),
    });
    setFormOpen(true);
  };

  const save = async () => {
    if (!String(form.name || '').trim()) { toast('Name is required', 'error'); return; }
    setBusy(true);
    try {
      const payload = {
        ...form,
        ob: Math.round(Number(form.ob) || 0),
        creditDays: Math.round(Number(form.creditDays) || 30),
        isActive: !!form.isActive,
      };
      if (isClient) await api.saveClient(payload, edit ? String(edit.id) : undefined);
      else await api.saveVendor(payload, edit ? String(edit.id) : undefined);
      toast(`${isClient ? 'Client' : 'Vendor'} saved`, 'success');
      setFormOpen(false); parties.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save', 'error'); }
    finally { setBusy(false); }
  };

  const remove = async (row: Row) => {
    if (!window.confirm(`Delete ${row.name}? Existing trips reference this party.`)) return;
    try {
      if (isClient) await api.deleteClient(String(row.id)); else await api.deleteVendor(String(row.id));
      toast('Deleted', 'success'); setDetail(null); parties.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Delete failed', 'error'); }
  };

  const recordPayment = async () => {
    if (!detail || !Number(payForm.amount)) { toast('Enter a valid amount', 'error'); return; }
    setBusy(true);
    try {
      await api.createPayment({
        partyType: isClient ? 'client' : 'vendor',
        [isClient ? 'clientId' : 'vendorId']: detail.id,
        amount: Math.round(Number(payForm.amount)),
        date: payForm.date, method: payForm.method,
        bank: payForm.bank || '', ref: payForm.ref || '',
      });
      toast('Payment recorded', 'success'); setPayOpen(false);
      setPayForm({ amount: '', date: new Date().toISOString().slice(0, 10), method: 'Online Transfer', bank: '', ref: '' });
      parties.reload(); payments.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not record payment', 'error'); }
    finally { setBusy(false); }
  };

  const title = isClient ? 'Clients (Receivable)' : 'Vendors (Payable)';
  const wa = detail && isClient ? buildWhatsAppReminder(detail, {
    balance: detail.balance,
    unpaidTrips: allTrips.filter(t => t.client === detail.name && BILLED_STATUSES.includes(t.status) && t.status !== 'Paid'),
  }) : null;

  return <>
    <PageHeader eyebrow="Accounts" title={title} sub={isClient ? 'Opening balances, GST settings, credit days and live receivables.' : 'Brokers, opening balances and live vendor payables.'}
      actions={<>
        <div className="tabbar"><button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>List</button>{isClient && <button className={view === 'heat' ? 'active' : ''} onClick={() => setView('heat')}>Credit heat</button>}</div>
        <button className="btn" onClick={() => csvDownload(live, isClient ? 'PGT_Parties_Balance.csv' : 'PGT_Brokers_Payable.csv')}><Icon name="download" /> Export</button>
        <button className="btn btn-primary" onClick={() => openForm()}><Icon name="plus" /> {isClient ? 'Add client' : 'Add vendor'}</button>
      </>} />

    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      <StatCard label={isClient ? 'Total parties' : 'Total brokers'} value={live.length} icon={isClient ? 'clients' : 'vendors'} tone="brand" />
      <StatCard label={isClient ? 'Total receivable' : 'Total payable'} value={money(total)} icon="finance" tone={isClient ? 'info' : 'danger'} />
      <StatCard label="With open balance" value={live.filter(p => Number(p.balance) > 0).length} icon="activity" tone="warning" />
      {isClient ? <StatCard label="Critical credit" value={heat.filter(h => h.band === 'critical').length} icon="alert" tone="danger" />
        : <StatCard label="Inactive" value={live.filter(p => !p.isActive).length} icon="box" tone="neutral" />}
    </div>

    <Card tight>
      <div className="card-head">
        <div style={{ position: 'relative', minWidth: 260, maxWidth: 420, flex: 1 }}>
          <Icon name="search" size={15} style={{ position: 'absolute', left: 11, top: 10, color: 'var(--text-3)' }} />
          <input className="input" style={{ paddingLeft: 34 }} placeholder={`Search ${title.toLowerCase()}…`} value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <span className="subtle" style={{ fontSize: 12 }}>{filtered.length} records</span>
      </div>
      {parties.loading ? <TableSkeleton rows={8} />
        : filtered.length === 0 ? <EmptyState icon={isClient ? 'clients' : 'vendors'} title={`No ${title.toLowerCase()} found`} text="Add a party to get started." />
        : view === 'heat' && isClient ? <div className="table-wrap"><table>
          <thead><tr><th>Client</th><th>Band</th><th className="right">Outstanding</th><th className="right">Days out</th><th className="right">Overdue</th><th className="right">Credit days</th><th className="right">Trips</th><th>Heat</th><th></th></tr></thead>
          <tbody>{heat.filter(h => !debounced || h.name.toLowerCase().includes(debounced.toLowerCase())).map(h => <tr key={h.id} onClick={() => setDetail(live.find(p => p.id === h.id) || null)} style={{ cursor: 'pointer' }}>
            <td><strong>{h.name}</strong></td>
            <td><Badge tone={BAND_TONE[h.band] as any} dot>{h.band}</Badge></td>
            <td className="right number">{money(h.balance)}</td>
            <td className="right number">{h.daysOut}</td>
            <td className="right number">{h.overdueBy}</td>
            <td className="right number">{h.creditDays}</td>
            <td className="right number">{h.tripVol}</td>
            <td style={{ minWidth: 100 }}><div className="heat-bar"><div style={{ width: `${Math.max(4, h.heatScore)}%`, background: h.band === 'critical' ? 'var(--danger)' : h.band === 'late' ? 'var(--warning)' : 'var(--success)' }} /></div></td>
            <td><button className="btn btn-sm" onClick={e => { e.stopPropagation(); const cl = live.find(p => p.id === h.id); if (cl && wa?.url) { window.open(wa.url, '_blank'); api.clientReminder(String(cl.id), { message: wa.message }).catch(() => {}); } }}>WhatsApp</button></td>
          </tr>)}</tbody>
        </table></div>
        : <div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>{isClient ? 'Credit days' : 'Bank'}</th><th className="right">Opening</th><th className="right">Balance</th><th>Status</th><th></th></tr></thead>
          <tbody>{filtered.map(p => <tr key={p.id} onClick={() => setDetail(p)} style={{ cursor: 'pointer' }}>
            <td><strong>{p.name}</strong> {p.isGSTClient && <Badge tone="info">GST {p.gstPct}%</Badge>}</td>
            <td className="muted">{isClient ? (p.contact || p.email || '—') : (p.type || 'broker')}</td>
            <td className="mono muted">{p.phone || '—'}</td>
            <td className="muted">{isClient ? (p.creditDays ?? 30) : (p.bank || '—')}</td>
            <td className="right number muted">{money(p.ob)}</td>
            <td className="right number"><strong style={{ color: Number(p.balance) > 0 ? (isClient ? 'var(--success)' : 'var(--danger)') : 'var(--text-3)' }}>{money(p.balance)}</strong></td>
            <td><Badge tone={p.isActive ? 'success' : 'danger'} dot>{p.isActive ? 'Active' : 'Inactive'}</Badge></td>
            <td><button className="icon-btn" onClick={e => { e.stopPropagation(); setDetail(p); }}><Icon name="eye" size={16} /></button></td>
          </tr>)}</tbody>
        </table></div>}
    </Card>

    {detail && <>
      <div className="drawer-backdrop" onClick={() => setDetail(null)} />
      <aside className="drawer">
        <div className="drawer-head">
          <div><div className="eyebrow">{isClient ? 'CLIENT' : 'VENDOR'} ACCOUNT</div><h2 style={{ fontSize: 19 }}>{detail.name}</h2></div>
          <button className="icon-btn" onClick={() => setDetail(null)}><Icon name="x" /></button>
        </div>
        <div style={{ padding: 22 }}>
          <div className="card stat" style={{ marginBottom: 14 }}><div className="stat-label">Live balance</div><div className="stat-value number">{money(detail.balance)}</div></div>
          <div className="row wrap" style={{ gap: 8, marginBottom: 18 }}>
            <button className="btn btn-primary btn-sm" onClick={() => setPayOpen(true)}><Icon name="plus" size={14} /> Record payment</button>
            <button className="btn btn-sm" onClick={() => { setDetail(null); openForm(detail); }}><Icon name="edit" size={14} /> Edit</button>
            {isClient && wa?.url && <a className="btn btn-sm" href={wa.url} target="_blank" rel="noreferrer" onClick={() => api.clientReminder(String(detail.id), { message: wa.message }).catch(() => {})}><Icon name="phone" size={14} /> WhatsApp</a>}
            <button className="btn btn-danger btn-sm" onClick={() => remove(detail)}><Icon name="trash" size={14} /> Delete</button>
          </div>
          <div className="stat-label" style={{ marginBottom: 10 }}>Account statement ({ledger.length} entries)</div>
          {ledger.length ? <div className="table-wrap"><table>
            <thead><tr><th>Date</th><th>Voucher</th><th>Description</th><th className="right">Debit</th><th className="right">Credit</th><th className="right">Balance</th></tr></thead>
            <tbody>{ledger.map(e => <tr key={e.id}>
              <td className="muted">{e.date ? dateLabel(e.date) : '—'}</td>
              <td className="mono">{e.vno}</td>
              <td style={{ fontSize: 12 }}>{e.desc}{e.isGST ? ` · GST ${e.gstPct}%` : ''}{e.munshiyana ? ` · Munshiyana ${money(e.munshiyana)}` : ''}</td>
              <td className="right number">{e.debit ? money(e.debit) : '—'}</td>
              <td className="right number">{e.credit ? money(e.credit) : '—'}</td>
              <td className="right number"><strong>{money(e.balance)}</strong></td>
            </tr>)}</tbody>
          </table></div> : <EmptyState icon="receipt" title="No ledger entries" />}
        </div>
      </aside>
    </>}

    <Modal open={formOpen} onClose={() => setFormOpen(false)} title={edit ? `Edit ${edit.name}` : isClient ? 'New client' : 'New vendor'}
      footer={<><button className="btn" onClick={() => setFormOpen(false)}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="form-grid">
        <div className="field"><label>Name *</label><input className="input" value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
        <div className="field"><label>{isClient ? 'Contact person' : 'Broker type'}</label><input className="input" value={isClient ? (form.contact || '') : (form.type || 'broker')} onChange={e => setForm({ ...form, [isClient ? 'contact' : 'type']: e.target.value })} /></div>
        <div className="field"><label>Phone</label><input className="input" value={form.phone || ''} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
        <div className="field"><label>Email / Bank</label><input className="input" value={isClient ? (form.email || '') : (form.bank || '')} onChange={e => setForm({ ...form, [isClient ? 'email' : 'bank']: e.target.value })} /></div>
        {isClient && <div className="field"><label>Address</label><input className="input" value={form.address || ''} onChange={e => setForm({ ...form, address: e.target.value })} /></div>}
        <div className="field"><label>Opening balance (PKR)</label><input type="number" className="input" value={form.ob ?? 0} onChange={e => setForm({ ...form, ob: e.target.value })} /></div>
        {isClient && <div className="field"><label>Credit days</label><input type="number" className="input" value={form.creditDays ?? 30} onChange={e => setForm({ ...form, creditDays: e.target.value })} /></div>}
        {isClient && <div className="field"><label>NTN / CNIC</label><input className="input" value={form.ntnCnic || ''} onChange={e => setForm({ ...form, ntnCnic: e.target.value })} /></div>}
        <div className="field"><label>Status</label><select className="select" value={form.isActive === false ? 'Inactive' : 'Active'} onChange={e => setForm({ ...form, isActive: e.target.value === 'Active' })}><option>Active</option><option>Inactive</option></select></div>
      </div>
      {isClient && <div className="gst-box" style={{ marginTop: 16 }}>
        <label className="check"><input type="checkbox" checked={!!form.isGSTClient} onChange={e => setForm({ ...form, isGSTClient: e.target.checked })} /> <strong>GST client</strong> — apply GST to all invoices</label>
        {form.isGSTClient && <div className="row wrap" style={{ gap: 14, marginTop: 12 }}>
          <div className="field" style={{ width: 120 }}><label>GST rate %</label><input type="number" className="input" value={form.gstPct ?? '16'} onChange={e => setForm({ ...form, gstPct: e.target.value })} /></div>
          <label className="check"><input type="checkbox" checked={!!form.gstDeduct20} onChange={e => setForm({ ...form, gstDeduct20: e.target.checked })} /> Deduct 20% from GST</label>
        </div>}
      </div>}
    </Modal>

    <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Record payment · ${detail?.name || ''}`}
      footer={<><button className="btn" onClick={() => setPayOpen(false)}>Cancel</button><button className="btn btn-primary" onClick={recordPayment} disabled={busy}>Save payment</button></>}>
      <div className="form-grid">
        <div className="field"><label>Amount (PKR)</label><input type="number" className="input" value={payForm.amount} onChange={e => setPayForm({ ...payForm, amount: e.target.value })} /></div>
        <div className="field"><label>Date</label><input type="date" className="input" value={payForm.date} onChange={e => setPayForm({ ...payForm, date: e.target.value })} /></div>
        <div className="field"><label>Method</label><select className="select" value={payForm.method} onChange={e => setPayForm({ ...payForm, method: e.target.value })}><option>Online Transfer</option><option>Cash</option><option>Cheque</option><option>Bank Draft</option></select></div>
        <div className="field"><label>Bank</label><select className="select" value={payForm.bank} onChange={e => setPayForm({ ...payForm, bank: e.target.value })}><option value="">—</option>{banks.data?.map(b => <option key={b.id} value={b.name}>{b.name}</option>)}</select></div>
        <div className="field"><label>Reference</label><input className="input" value={payForm.ref} onChange={e => setPayForm({ ...payForm, ref: e.target.value })} placeholder="TRX-123456" /></div>
      </div>
    </Modal>
  </>;
}
