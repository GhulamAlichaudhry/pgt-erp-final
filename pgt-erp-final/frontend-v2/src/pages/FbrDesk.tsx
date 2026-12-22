import { useEffect, useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { dateLabel, money } from '../lib/format';
import { Badge, Card, EmptyState, Modal, PageHeader, StatCard, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

const emptyService = {
  name: 'Road freight', hsCode: '', uom: 'Numbers, pieces, units', saleType: 'Services',
  rate: '16%', sroScheduleNo: '', sroItemSerialNo: '', isDefault: true,
};
const toneFor = (s: string) => {
  const v = String(s || '').toLowerCase();
  return v === 'submitted' || v === 'registered' ? 'success' : v === 'failed' ? 'danger' : v === 'queued' || v === 'submitting' ? 'info' : 'warning';
};

export function FbrDesk() {
  const toast = useToast();
  const [tab, setTab] = useState<'invoices' | 'seller' | 'services' | 'lookup'>('invoices');
  const [seller, setSeller] = useState<Row>({});
  const [services, setServices] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Row>(emptyService);
  const [editing, setEditing] = useState<Row | null>(null);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [lookup, setLookup] = useState('');
  const [buyer, setBuyer] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);

  const status = useAsync(() => api.fbrStatus(), [tab]);
  const invoices = useAsync(() => tab === 'invoices' ? api.invoices() : Promise.resolve([]), [tab]);
  const trips = useAsync(() => api.trips({ all: true }).then(r => r.data || []), []);
  const owners = status.data?.seller || {};

  const loadServices = async () => {
    const rows = await api.fbrServices();
    setServices(rows || []);
  };
  const loadSeller = async () => {
    const s = await api.fbrSeller();
    setSeller(s || {});
  };
  useEffect(() => {
    if (tab === 'services') loadServices().catch(() => {});
    if (tab === 'seller') loadSeller().catch(() => {});
  }, [tab]);

  const saveSeller = async () => {
    setBusy(true);
    try { await api.saveFbrSeller(seller); toast('Seller profile saved', 'success'); status.reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not save', 'error'); }
    finally { setBusy(false); }
  };

  const saveService = async () => {
    setBusy(true);
    try {
      await api.saveFbrService(draft, editing ? String(editing.id) : undefined);
      toast('Service mapping saved', 'success'); setServiceOpen(false); setEditing(null); setDraft(emptyService);
      await loadServices();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save', 'error'); }
    finally { setBusy(false); }
  };

  const issueInvoice = async (tripId: string) => {
    setBusy(true);
    try { await api.createInvoiceFromTrip(tripId); toast('Invoice queued for FBR submission', 'success'); invoices.reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not issue invoice', 'error'); }
    finally { setBusy(false); }
  };

  const resubmit = async (row: Row, confirmNotInIris = false) => {
    setBusy(true);
    try { await api.resubmitInvoice(String(row.id)); toast('Invoice resubmitted', 'success'); invoices.reload(); }
    catch (e: any) {
      if (String(e?.message || '').includes('IRIS') && !confirmNotInIris && window.confirm('Invoice not found in IRIS. Resubmit anyway?')) { await resubmit(row, true); return; }
      toast(e instanceof Error ? e.message : 'Could not resubmit', 'error');
    }
    finally { setBusy(false); }
  };

  const rows = invoices.data || [];
  const submitted = rows.filter(r => String(r.status || '').toLowerCase() === 'submitted').length;
  const failed = rows.filter(r => String(r.status || '').toLowerCase() === 'failed').length;

  return <>
    <PageHeader eyebrow="Finance" title="FBR digital invoicing" sub="Seller profile, service codes, buyer lookup and invoice submission status."
      actions={<>
        <div className="tabbar">
          <button className={tab === 'invoices' ? 'active' : ''} onClick={() => setTab('invoices')}>Invoices</button>
          <button className={tab === 'seller' ? 'active' : ''} onClick={() => setTab('seller')}>Seller</button>
          <button className={tab === 'services' ? 'active' : ''} onClick={() => setTab('services')}>Service codes</button>
          <button className={tab === 'lookup' ? 'active' : ''} onClick={() => setTab('lookup')}>Buyer lookup</button>
        </div>
        <Badge tone={status.data?.enabled ? 'success' : 'warning'} dot>{status.data?.enabled ? 'FBR configured' : 'Not configured'}</Badge>
      </>} />

    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      <StatCard label="Invoices" value={rows.length} icon="receipt" tone="brand" />
      <StatCard label="Submitted" value={submitted} icon="check" tone="success" />
      <StatCard label="Failed" value={failed} icon="alert" tone="danger" />
      <StatCard label="Seller NTN" value={owners.ntnCnic || ownerOf(status.data) || '—'} icon="file" tone="info" />
    </div>

    {tab === 'invoices' && <Card title="Tax invoices" desc="Issue from a billed trip, resubmit failures" tight>
      {invoices.loading ? <TableSkeleton rows={8} /> : rows.length === 0 ? <EmptyState icon="receipt" title="No invoices yet" text="Issue one from a billed trip using the button below." />
        : <div className="table-wrap"><table>
          <thead><tr><th>Invoice</th><th>Date</th><th>Buyer</th><th className="right">Total</th><th>Status</th><th>QR</th><th></th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.id}>
            <td className="mono"><strong>{r.invoiceNumber || r.number || `#${r.id}`}</strong></td>
            <td className="muted">{dateLabel(r.date || r.createdAt)}</td>
            <td>{r.buyerName || r.clientName || '—'}</td>
            <td className="right number">{money(r.totalAmount ?? r.invoiceTotal ?? r.totalInvoice)}</td>
            <td><Badge tone={toneFor(r.status) as any} dot>{r.status || '—'}</Badge></td>
            <td>{r.qrCode || r.qr ? <Icon name="check" size={15} style={{ color: 'var(--success)' }} /> : '—'}</td>
            <td><button className="btn btn-sm" disabled={busy} onClick={() => resubmit(r)}>Resubmit</button></td>
          </tr>)}</tbody>
        </table></div>}
      <div style={{ padding: 16 }}>
        <div className="stat-label" style={{ marginBottom: 9 }}>Issue invoice from trip</div>
        <div className="row wrap" style={{ gap: 8 }}>
          <select className="select" id="fbr-trip" style={{ maxWidth: 420 }}><option value="">Select billed trip…</option>{trips.data?.filter(t => ['Delivered', 'Invoiced', 'Paid'].includes(t.status)).map(t => <option key={t.id} value={t.id}>#{t.id} · {t.client} · {t.route} · {money(t.cFreight)}</option>)}</select>
          <button className="btn btn-primary" onClick={() => {
            const sel = (document.getElementById('fbr-trip') as HTMLSelectElement)?.value;
            if (!sel) { toast('Select a trip', 'error'); return; }
            issueInvoice(sel);
          }}><Icon name="plus" /> Issue invoice</button>
        </div>
      </div>
    </Card>}

    {tab === 'seller' && <Card title="Seller profile" desc="FBR registered seller details — the security token is never shown again">
      <div className="form-grid">
        {[['businessName', 'Business name'], ['ntnCnic', 'NTN / STRN'], ['province', 'Province'], ['address', 'Address'], ['phone', 'Phone'], ['email', 'Email'], ['bankName', 'Bank'], ['bankAccount', 'Bank account'], ['bankNumber', 'Bank number'], ['scenarioId', 'Scenario ID (SN019)'], ['defaultSaleType', 'Default sale type']].map(([k, label]) => (
          <div className="field" key={k}><label>{label}</label><input className="input" value={seller[k] || ''} onChange={e => setSeller({ ...seller, [k]: e.target.value })} /></div>
        ))}
      </div>
      <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={saveSeller} disabled={busy}>Save seller profile</button>
    </Card>}

    {tab === 'services' && <Card title="Service codes" desc="Map PGT products to FBR HS codes and SRO schedules"
      action={<button className="btn btn-primary btn-sm" onClick={() => { setEditing(null); setDraft(emptyService); setServiceOpen(true); }}><Icon name="plus" /> Add service</button>} tight>
      {services.length === 0 ? <EmptyState icon="file" title="No service codes" text="Add a mapping to issue invoices." />
        : <div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>HS code</th><th>UOM</th><th>Rate</th><th>SRO schedule</th><th>SRO serial</th><th>Default</th><th></th></tr></thead>
          <tbody>{services.map(s => <tr key={s.id}>
            <td><strong>{s.name}</strong></td><td className="mono">{s.hsCode || '—'}</td><td>{s.uom || '—'}</td>
            <td>{s.rate || '—'}</td><td>{s.sroScheduleNo || '—'}</td><td>{s.sroItemSerialNo || '—'}</td>
            <td>{s.isDefault ? <Badge tone="success" dot>Default</Badge> : '—'}</td>
            <td><div className="row-actions"><button className="btn btn-sm" onClick={() => { setEditing(s); setDraft({ ...s }); setServiceOpen(true); }}>Edit</button><button className="icon-btn" onClick={async () => { if (!window.confirm('Delete service code?')) return; await api.deleteFbrService(String(s.id)); await loadServices(); }}><Icon name="trash" size={15} /></button></div></td>
          </tr>)}</tbody>
        </table></div>}
    </Card>}

    {tab === 'lookup' && <div className="grid grid-2">
      <Card title="Buyer lookup" desc="Verify a buyer registration number against FBR">
        <div className="row" style={{ gap: 8 }}><input className="input" placeholder="NTN / CNIC / registration no." value={lookup} onChange={e => setLookup(e.target.value)} />
          <button className="btn btn-primary" onClick={async () => { try { const r = await api.fbrBuyerLookup(lookup); setBuyer(r || null); toast('Buyer found', 'success'); } catch (e) { toast(String(e), 'error'); } }}>Lookup</button></div>
        {buyer && <div style={{ marginTop: 16 }}>{Object.entries(buyer).filter(([, v]) => typeof v !== 'object').map(([k, v]) => <div key={k} className="row between" style={{ padding: '7px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}><span className="muted">{k}</span><strong>{String(v ?? '—')}</strong></div>)}</div>}
      </Card>
      <Card title="Reference data" desc="Provinces, purposes and exemptions from FBR">
        <div className="stack" style={{ gap: 14 }}>
          {['provinces', 'sale-types', 'uom', 'exemptions'].map(kind => <ReferenceList key={kind} kind={kind} />)}
        </div>
      </Card>
    </div>}

    <Modal open={serviceOpen} onClose={() => setServiceOpen(false)} title={editing ? 'Edit service code' : 'New service code'}
      footer={<><button className="btn" onClick={() => setServiceOpen(false)}>Cancel</button><button className="btn btn-primary" onClick={saveService} disabled={busy}>Save</button></>}>
      <div className="form-grid">
        {[['name', 'Service name'], ['hsCode', 'HS code'], ['uom', 'UOM'], ['saleType', 'Sale type'], ['rate', 'Tax rate'], ['sroScheduleNo', 'SRO schedule no.'], ['sroItemSerialNo', 'SRO item serial no.']].map(([k, label]) => (
          <div className="field" key={k}><label>{label}</label><input className="input" value={draft[k] || ''} onChange={e => setDraft({ ...draft, [k]: e.target.value })} /></div>
        ))}
        <label className="check"><input type="checkbox" checked={!!draft.isDefault} onChange={e => setDraft({ ...draft, isDefault: e.target.checked })} /> Default service</label>
      </div>
    </Modal>
  </>;
}

const ownerOf = (s: any) => s?.seller?.ntnCnic || s?.ntnCnic || '—';

function ReferenceList({ kind }: { kind: string }) {
  const data = useAsync(() => api.fbrReference(kind), [kind]);
  return <div><div className="stat-label" style={{ marginBottom: 6 }}>{kind.replace('-', ' ')}</div>
    <div className="row wrap" style={{ gap: 6 }}>{data.data?.map((r, i) => <Badge key={i}>{String(r.name || r.code || r.label || r.value || r)}</Badge>)}</div>
  </div>;
}
