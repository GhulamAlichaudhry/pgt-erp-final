import { useEffect, useMemo, useState } from 'react';
import { api, type Row } from '../lib/api';
import {
  computeGstInvoice, computeTripProfit, findTripAnomalies, tripMarginPct,
  TRIP_STATUSES, PROVINCES, BASE_VTYPES, BASE_PRODUCTS,
} from '../lib/formulas';
import { money } from '../lib/format';
import { Badge, Modal, useToast } from './ui';

const blank = (): Row => ({
  date: new Date().toISOString().slice(0, 10), client: '', broker: '', vehicle: '',
  vtype: '40 Ft Container', builty: '', bl: '', product: '', route: '', province: 'Punjab', weight: '',
  freightMode: 'lumpSum', cRate: '', cFreight: '',
  vFreightMode: 'lumpSum', vRate: '', vFreight: '',
  munshiyana: '0', localShift: '0', clientHalting: '0', vendorHalting: '0',
  weightStationCharges: '0', vendorWeightStation: '0',
  driverId: '', driverName: '', driverPhone: '',
  isGSTInvoice: false, gstPct: '16', gstDeduct20: false,
  status: 'Booked',
});

type Props = {
  open: boolean; init?: Row | null; onClose: () => void; onSaved: () => void;
};

export function TripFormModal({ open, init, onClose, onSaved }: Props) {
  const toast = useToast();
  const [form, setForm] = useState<Row>(blank);
  const [clients, setClients] = useState<Row[]>([]);
  const [vendors, setVendors] = useState<Row[]>([]);
  const [fleet, setFleet] = useState<Row[]>([]);
  const [staff, setStaff] = useState<Row[]>([]);
  const [trips, setTrips] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [newClient, setNewClient] = useState('');
  const [newVendor, setNewVendor] = useState('');
  const [addClient, setAddClient] = useState(false);
  const [addVendor, setAddVendor] = useState(false);

  const isEdit = !!init?.id;

  useEffect(() => {
    if (!open) return;
    Promise.all([
      api.clients().catch(() => []), api.vendors().catch(() => []),
      api.fleet().catch(() => []), api.staff().catch(() => []),
      api.trips({ limit: 500 }).then(r => r.data || []).catch(() => []),
    ]).then(([c, v, f, s, t]) => { setClients(c); setVendors(v); setFleet(f); setStaff(s); setTrips(t); });
    setForm(init ? {
      ...blank(), ...init,
      clientHalting: init.clientHalting ?? init.haltingCharges ?? 0,
      vendorHalting: init.vendorHalting ?? 0,
      weightStationCharges: init.weightStationCharges ?? 0,
      vendorWeightStation: init.vendorWeightStation ?? 0,
      munshiyana: init.munshiyana ?? 0,
      localShift: init.localShift ?? 0,
      gstPct: init.gstPct || '16',
      province: init.province || 'Punjab',
    } : blank());
    setWarnings([]); setNewClient(''); setNewVendor(''); setAddClient(false); setAddVendor(false);
  }, [open, init]);

  const upd = (k: string, raw: unknown) => {
    setForm(prev => {
      const n: Row = { ...prev, [k]: raw };
      // Client GST settings auto-apply when client is selected
      if (k === 'client' && raw) {
        const cl = clients.find(c => c.name === raw);
        if (cl?.isGSTClient && !n.isGSTInvoice) {
          n.isGSTInvoice = true;
          n.gstPct = cl.gstPct || '16';
          n.gstDeduct20 = !!cl.gstDeduct20;
        }
      }
      const w = Number(n.weight) || 0;
      if (n.freightMode === 'perTon') {
        const cr = Number(n.cRate) || 0;
        if (cr > 0 && w > 0) n.cFreight = String(Math.round(w * cr));
      }
      if (n.vFreightMode === 'perTon') {
        const vr = Number(n.vRate) || 0;
        if (vr > 0 && w > 0) n.vFreight = String(Math.round(w * vr));
      }
      // Canonical profit formula — exact parity with v1 + backend
      n.profit = computeTripProfit({
        cFr: Number(n.cFreight) || 0, wsc: Number(n.weightStationCharges) || 0,
        ch: Number(n.clientHalting) || 0, vFr: Number(n.vFreight) || 0,
        mu: Number(n.munshiyana) || 0, vh: Number(n.vendorHalting) || 0,
        vwsc: Number(n.vendorWeightStation) || 0,
      });
      const tax = computeGstInvoice({
        cFreight: Number(n.cFreight) || 0, clientHalting: Number(n.clientHalting) || 0,
        gstPct: n.gstPct, gstDeduct20: n.gstDeduct20, isGSTInvoice: n.isGSTInvoice,
      });
      Object.assign(n, tax);
      return n;
    });
  };

  const preview = useMemo(() => {
    const profit = computeTripProfit({
      cFr: Number(form.cFreight) || 0, wsc: Number(form.weightStationCharges) || 0,
      ch: Number(form.clientHalting) || 0, vFr: Number(form.vFreight) || 0,
      mu: Number(form.munshiyana) || 0, vh: Number(form.vendorHalting) || 0,
      vwsc: Number(form.vendorWeightStation) || 0,
    });
    const tax = computeGstInvoice({
      cFreight: Number(form.cFreight) || 0, clientHalting: Number(form.clientHalting) || 0,
      gstPct: form.gstPct, gstDeduct20: form.gstDeduct20, isGSTInvoice: form.isGSTInvoice,
    });
    return { profit, margin: tripMarginPct({ cFreight: form.cFreight, profit }), tax };
  }, [form]);

  const save = async (confirmDuplicate = false) => {
    if (!form.client || !form.broker || !form.vehicle) { toast('Select client, broker and vehicle', 'error'); return; }
    setBusy(true);
    try {
      const payload = {
        ...form,
        cFreight: Math.round(Number(form.cFreight) || 0),
        vFreight: Math.round(Number(form.vFreight) || 0),
        munshiyana: Math.round(Number(form.munshiyana) || 0),
        localShift: Math.round(Number(form.localShift) || 0),
        clientHalting: Math.round(Number(form.clientHalting) || 0),
        vendorHalting: Math.round(Number(form.vendorHalting) || 0),
        weightStationCharges: Math.round(Number(form.weightStationCharges) || 0),
        vendorWeightStation: Math.round(Number(form.vendorWeightStation) || 0),
        profit: preview.profit,
        gstAmount: preview.tax.gstAmount,
        gstDeduction: preview.tax.gstDeduction,
        totalInvoice: preview.tax.totalInvoice,
        incomeTax: preview.tax.incomeTax,
        invoiceTotal: preview.tax.invoiceTotal,
        confirmDuplicate,
      };
      if (isEdit) await api.updateTrip(String(init!.id), payload);
      else await api.createTrip(payload);
      toast(isEdit ? 'Trip updated' : 'Trip created', 'success');
      onSaved(); onClose();
    } catch (e: any) {
      if (e?.status === 409 && e?.code === 'POSSIBLE_DUPLICATE' || String(e?.message || '').includes('Possible duplicate')) {
        setWarnings(e.warnings || []);
        if (!window.confirm(`${e.message}\n\nSave anyway?`)) { setBusy(false); return; }
        await save(true);
        return;
      }
      toast(e instanceof Error ? e.message : 'Could not save trip', 'error');
    } finally { setBusy(false); }
  };

  const addNewParty = async (kind: 'client' | 'vendor') => {
    const name = kind === 'client' ? newClient.trim() : newVendor.trim();
    if (!name) return;
    try {
      if (kind === 'client') { const r = await api.saveClient({ name }); setClients(c => [...c, r]); upd('client', r.name || name); setAddClient(false); setNewClient(''); }
      else { const r = await api.saveVendor({ name }); setVendors(v => [...v, r]); upd('broker', r.name || name); setAddVendor(false); setNewVendor(''); }
      toast(`${kind === 'client' ? 'Client' : 'Vendor'} added`, 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not add party', 'error'); }
  };

  const anomalies = useMemo(() => findTripAnomalies(form, trips, init?.id ?? null), [form, trips, init]);

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? `Edit trip #${init?.id}` : 'New trip entry'}
      footer={<>
        {warnings.length > 0 && <span className="danger-text" style={{ fontSize: 12 }}>{warnings[0]}</span>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={() => save()} disabled={busy}>{busy ? 'Saving…' : isEdit ? 'Update trip' : 'Create trip'}</button>
      </>}>
      <div style={{ display: 'grid', gap: 16 }}>
        {/* Live profit banner — same formula as v1 */}
        <div className={`profit-banner ${preview.profit >= 0 ? 'pos' : 'neg'}`}>
          <div><div className="profit-label">Projected profit</div><strong className="profit-value">{money(preview.profit)}</strong></div>
          <div className="row" style={{ gap: 8 }}>
            <Badge tone={preview.margin < 8 ? 'danger' : 'success'}>{preview.margin.toFixed(1)}% margin</Badge>
            {form.isGSTInvoice && <Badge tone="info">GST {form.gstPct}%</Badge>}
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">Trip basics</div>
          <div className="form-grid">
            <div className="field"><label>Date</label><input type="date" className="input" value={form.date || ''} onChange={e => upd('date', e.target.value)} /></div>
            <div className="field"><label>Status</label><select className="select" value={form.status || 'Booked'} onChange={e => upd('status', e.target.value)}>{TRIP_STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
            <div className="field"><label>Client</label>
              {addClient ? <div className="row" style={{ gap: 6 }}><input className="input" placeholder="New client name" value={newClient} onChange={e => setNewClient(e.target.value)} /><button className="btn btn-sm btn-primary" onClick={() => addNewParty('client')}>Add</button><button className="btn btn-sm" onClick={() => setAddClient(false)}>✕</button></div>
                : <div className="row" style={{ gap: 6 }}><select className="select" value={form.client || ''} onChange={e => upd('client', e.target.value)}><option value="">Select client</option>{clients.map(c => <option key={c.id} value={c.name}>{c.name}{c.isGSTClient ? ' · GST' : ''}</option>)}</select><button className="btn btn-sm" onClick={() => setAddClient(true)} title="Add client">＋</button></div>}
            </div>
            <div className="field"><label>Broker / vendor</label>
              {addVendor ? <div className="row" style={{ gap: 6 }}><input className="input" placeholder="New broker name" value={newVendor} onChange={e => setNewVendor(e.target.value)} /><button className="btn btn-sm btn-primary" onClick={() => addNewParty('vendor')}>Add</button><button className="btn btn-sm" onClick={() => setAddVendor(false)}>✕</button></div>
                : <div className="row" style={{ gap: 6 }}><select className="select" value={form.broker || ''} onChange={e => upd('broker', e.target.value)}><option value="">Select broker</option>{vendors.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}</select><button className="btn btn-sm" onClick={() => setAddVendor(true)} title="Add broker">＋</button></div>}
            </div>
            <div className="field"><label>Vehicle</label><select className="select" value={form.vehicle || ''} onChange={e => upd('vehicle', e.target.value)}><option value="">Select vehicle</option>{fleet.map(v => <option key={v.id} value={v.reg}>{v.reg} · {v.type || ''}</option>)}</select></div>
            <div className="field"><label>Vehicle type</label><select className="select" value={form.vtype || ''} onChange={e => upd('vtype', e.target.value)}>{[...new Set([...BASE_VTYPES, ...fleet.map(v => v.type).filter(Boolean), ...(form.vtype ? [form.vtype] : [])])].map(v => <option key={v}>{v}</option>)}</select></div>
            <div className="field"><label>Product</label><input className="input" list="pgt-products" value={form.product || ''} onChange={e => upd('product', e.target.value)} /><datalist id="pgt-products">{BASE_PRODUCTS.map(p => <option key={p} value={p} />)}</datalist></div>
            <div className="field"><label>Province</label><select className="select" value={form.province || 'Punjab'} onChange={e => upd('province', e.target.value)}>{PROVINCES.map(p => <option key={p}>{p}</option>)}</select></div>
            <div className="field"><label>Route</label><input className="input" placeholder="From → To" value={form.route || ''} onChange={e => upd('route', e.target.value)} /></div>
            <div className="field"><label>Weight (tons)</label><input type="number" step="0.01" className="input" value={form.weight ?? ''} onChange={e => upd('weight', e.target.value)} /></div>
            <div className="field"><label>Builty no.</label><input className="input" value={form.builty || ''} onChange={e => upd('builty', e.target.value)} /></div>
            <div className="field"><label>BL no.</label><input className="input" value={form.bl || ''} onChange={e => upd('bl', e.target.value)} /></div>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">Freight & charges <span className="muted">— profit = cFreight + WSC + client halting − vFreight + munshiyana − vendor halting − vendor WSC</span></div>
          <div className="grid grid-2" style={{ gap: 14 }}>
            <div className="charge-box">
              <div className="charge-title">Client freight</div>
              <div className="modebtn">
                <button type="button" className={form.freightMode === 'lumpSum' ? 'active' : ''} onClick={() => upd('freightMode', 'lumpSum')}>Lump Sum</button>
                <button type="button" className={form.freightMode === 'perTon' ? 'active' : ''} onClick={() => { upd('freightMode', 'perTon'); if (Number(form.cRate) > 0 && Number(form.weight) > 0) upd('cFreight', String(Math.round(Number(form.weight) * Number(form.cRate)))); }}>Per Ton</button>
              </div>
              {form.freightMode === 'perTon' && <div className="field"><label>Rate / ton</label><input type="number" className="input" value={form.cRate ?? ''} onChange={e => upd('cRate', e.target.value)} /></div>}
              <div className="field"><label>Client freight (PKR)</label><input type="number" className="input" value={form.cFreight ?? ''} onChange={e => upd('cFreight', e.target.value)} /></div>
              <div className="field"><label>Client halting</label><input type="number" className="input" value={form.clientHalting ?? '0'} onChange={e => upd('clientHalting', e.target.value)} /></div>
              <div className="field"><label>Weight station charges (client)</label><input type="number" className="input" value={form.weightStationCharges ?? '0'} onChange={e => upd('weightStationCharges', e.target.value)} /></div>
              <div className="field"><label>Local / shift (pass-through)</label><input type="number" className="input" value={form.localShift ?? '0'} onChange={e => upd('localShift', e.target.value)} /></div>
            </div>
            <div className="charge-box">
              <div className="charge-title">Vendor freight</div>
              <div className="modebtn">
                <button type="button" className={form.vFreightMode === 'lumpSum' ? 'active' : ''} onClick={() => upd('vFreightMode', 'lumpSum')}>Lump Sum</button>
                <button type="button" className={form.vFreightMode === 'perTon' ? 'active' : ''} onClick={() => { upd('vFreightMode', 'perTon'); if (Number(form.vRate) > 0 && Number(form.weight) > 0) upd('vFreight', String(Math.round(Number(form.weight) * Number(form.vRate)))); }}>Per Ton</button>
              </div>
              {form.vFreightMode === 'perTon' && <div className="field"><label>Rate / ton</label><input type="number" className="input" value={form.vRate ?? ''} onChange={e => upd('vRate', e.target.value)} /></div>}
              <div className="field"><label>Vendor freight (PKR)</label><input type="number" className="input" value={form.vFreight ?? ''} onChange={e => upd('vFreight', e.target.value)} /></div>
              <div className="field"><label>Vendor halting</label><input type="number" className="input" value={form.vendorHalting ?? '0'} onChange={e => upd('vendorHalting', e.target.value)} /></div>
              <div className="field"><label>Weight station charges (vendor)</label><input type="number" className="input" value={form.vendorWeightStation ?? '0'} onChange={e => upd('vendorWeightStation', e.target.value)} /></div>
              <div className="field"><label>Munshiyana (income)</label><input type="number" className="input" value={form.munshiyana ?? '0'} onChange={e => upd('munshiyana', e.target.value)} /></div>
            </div>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">GST invoice</div>
          <div className="row wrap" style={{ gap: 16, marginBottom: 12 }}>
            <label className="check"><input type="checkbox" checked={!!form.isGSTInvoice} onChange={e => upd('isGSTInvoice', e.target.checked)} /> GST invoice</label>
            {form.isGSTInvoice && <>
              <div className="field" style={{ width: 120 }}><label>GST %</label><input type="number" className="input" value={form.gstPct ?? '16'} onChange={e => upd('gstPct', e.target.value)} /></div>
              <label className="check"><input type="checkbox" checked={!!form.gstDeduct20} onChange={e => upd('gstDeduct20', e.target.checked)} /> Deduct 20% from GST</label>
            </>}
          </div>
          {form.isGSTInvoice && <div className="grid grid-4" style={{ gap: 8, fontSize: 12 }}>
            {[['Subtotal', (Number(form.cFreight) || 0) + (Number(form.clientHalting) || 0)], ['GST', preview.tax.gstAmount], ['Income tax 6%', preview.tax.incomeTax], ['GST deduction', preview.tax.gstDeduction], ['Gross invoice', preview.tax.totalInvoice], ['Net receivable', preview.tax.invoiceTotal]].map(([k, v]) => (
              <div key={String(k)} className="row between" style={{ padding: '6px 8px', background: 'var(--surface-2)', borderRadius: 6 }}>
                <span className="muted">{k}</span><strong className="number">{money(v as number)}</strong>
              </div>
            ))}
          </div>}
        </div>

        <div className="form-section">
          <div className="form-section-title">Driver assignment</div>
          <div className="form-grid">
            <div className="field"><label>Staff driver</label><select className="select" value={form.driverId || ''} onChange={e => { const d = staff.find(s => String(s.id) === e.target.value); upd('driverId', e.target.value); upd('driverName', d?.name || ''); upd('driverPhone', d?.phone || ''); }}><option value="">Unassigned / external</option>{staff.filter(s => s.status === 'Active').map(s => <option key={s.id} value={s.id}>{s.name} · {s.pos || s.position || ''}</option>)}</select></div>
            <div className="field"><label>External driver name</label><input className="input" value={form.driverName || ''} onChange={e => upd('driverName', e.target.value)} /></div>
            <div className="field"><label>Driver phone</label><input className="input" value={form.driverPhone || ''} onChange={e => upd('driverPhone', e.target.value)} /></div>
          </div>
        </div>

        {(anomalies.warnings.length > 0 || anomalies.blockers.length > 0) && <div className="note">
          {[...anomalies.blockers, ...anomalies.warnings].map((w, i) => <div key={i}>⚠ {w}</div>)}
        </div>}
      </div>
    </Modal>
  );
}
