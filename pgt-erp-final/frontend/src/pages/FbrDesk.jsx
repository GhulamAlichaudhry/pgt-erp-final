import { useEffect, useState } from 'react';
import * as API from '../api.js';
import { PROVINCES } from '../lib/fbrCatalog.js';

const emptyService = {
  name: 'Road freight',
  hsCode: '',
  uom: 'Numbers, pieces, units',
  saleType: 'Services',
  rate: '16%',
  sroScheduleNo: '',
  sroItemSerialNo: '',
  isDefault: true,
};

function statusColor(status) {
  if (status === 'registered') return { bg: '#F0FDF4', fg: '#166534' };
  if (status === 'failed') return { bg: '#FEF2F2', fg: '#991B1B' };
  if (status === 'uncertain') return { bg: '#FFF7ED', fg: '#C2410C' };
  if (status === 'queued' || status === 'submitting') return { bg: '#EFF6FF', fg: '#1D4ED8' };
  return { bg: '#F8FAFC', fg: '#64748B' };
}

export default function FbrDesk({ toast, section = 'all' }) {
  const [status, setStatus] = useState(null);
  const [seller, setSeller] = useState(null);
  const [services, setServices] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [draft, setDraft] = useState(emptyService);
  const [editing, setEditing] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [st, sv] = await Promise.all([
      API.fetchFbrStatus(),
      API.fetchFbrServices(),
    ]);
    setStatus(st.data);
    setSeller(st.data?.seller || {});
    setServices(sv.data || []);
    if (section !== 'settings') {
      const inv = await API.fetchInvoices();
      setInvoices(inv.data || []);
    }
  };

  useEffect(() => {
    load().catch((e) => toast(e.message));
  }, [section]);

  const saveSeller = async () => {
    setBusy(true);
    try {
      const saved = { ...seller };
      delete saved.saved;
      await API.saveFbrSeller(saved);
      toast('Seller profile saved. The security token was not changed.');
      await load();
    } catch (e) { toast(e.message); }
    finally { setBusy(false); }
  };

  const saveService = async () => {
    setBusy(true);
    try {
      if (editing) await API.updateFbrService(editing, draft);
      else await API.createFbrService(draft);
      setDraft(emptyService);
      setEditing(null);
      toast('Service mapping saved');
      await load();
    } catch (e) { toast(e.message); }
    finally { setBusy(false); }
  };

  const resubmit = async (row, confirmNotInIris) => {
    setBusy(true);
    try {
      const r = await API.resubmitFbrInvoice(row.id, confirmNotInIris);
      const inv = r.data;
      if (inv?.fbrInvoiceNo) toast(`FBR invoice ${inv.fbrInvoiceNo}`);
      else toast(inv?.error || 'Submission finished without an FBR number.');
      setConfirmId(null);
      await load();
    } catch (e) { toast(e.message); }
    finally { setBusy(false); }
  };

  const lookupProvinces = async () => {
    try {
      const r = await API.fetchFbrReference('provinces');
      const names = (r.data || []).map((p) => p.stateProvinceDesc || p.stateprovinceDesc).filter(Boolean);
      toast(names.length ? `FBR provinces: ${names.join(', ')}` : 'FBR returned no provinces.');
    } catch (e) { toast(e.message); }
  };

  if (!status || !seller) {
    return <div style={{ color: 'var(--mu)', padding: 12 }}>Loading FBR settings…</div>;
  }

  const showSettings = section === 'all' || section === 'settings';
  const showQueue = section === 'all' || section === 'queue';
  const saleTypes = status.saleTypes || [];

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="card">
        <div className="ch" style={{ background: status.enabled ? '#166534' : '#1B2A4A' }}>
          <div>
            <div className="ct sf" style={{ color: '#fff' }}>FBR Digital Invoicing</div>
            <div style={{ fontSize: 13, color: '#FFFFFF88' }}>PRAL DI API v1.12 · token is never shown</div>
          </div>
          <div style={{ color: '#FFB020', fontWeight: 800, fontSize: 13 }}>
            {status.enabled ? `On · ${status.environment}` : 'Off'}
          </div>
        </div>
        <div className="cp" style={{ fontSize: 13, color: 'var(--tx)' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <span className="bdg" style={{ background: status.tokenConfigured ? '#F0FDF4' : '#FEF2F2', color: status.tokenConfigured ? '#166534' : '#991B1B' }}>
              Security token: {status.tokenConfigured ? 'set in the environment' : 'not set'}
            </span>
            <span className="bdg" style={{ background: '#F8FAFC', color: '#1B2A4A' }}>
              Environment: {status.environment || 'not set (submission stays off)'}
            </span>
          </div>
          {status.endpoints && (
            <div style={{ fontFamily: 'monospace', fontSize: 13, color: 'var(--mu)', marginBottom: 8 }}>
              Validate {status.endpoints.validate}<br />Post {status.endpoints.post}
            </div>
          )}
          <div>Nothing is sent to FBR until <strong>FBR_ENV</strong> is <strong>sandbox</strong> or <strong>production</strong> and <strong>FBR_TOKEN</strong> is set on Railway. Start with sandbox.</div>
          {status.enabled && (
            <button className="btn b-o b-sm" style={{ marginTop: 10 }} onClick={lookupProvinces}>Load province names from FBR</button>
          )}
        </div>
      </div>

      {showSettings && (
        <>
          <div className="card">
            <div className="ch"><div className="ct">Seller profile sent to FBR</div></div>
            <div className="cp">
              <div className="fg fg2 mb14">
                <div className="fgp"><label className="flab">Business name</label>
                  <input className="fc" value={seller.businessName || ''} onChange={(e) => setSeller({ ...seller, businessName: e.target.value })} /></div>
                <div className="fgp"><label className="flab">NTN or CNIC (digits only)</label>
                  <input className="fc" value={seller.ntnCnic || ''} onChange={(e) => setSeller({ ...seller, ntnCnic: e.target.value })} placeholder="7, 9, or 13 digits" /></div>
                <div className="fgp"><label className="flab">Province</label>
                  <select className="fc" value={seller.province || ''} onChange={(e) => setSeller({ ...seller, province: e.target.value })}>
                    <option value="">Select…</option>
                    {PROVINCES.map((p) => <option key={p}>{p}</option>)}
                  </select></div>
                <div className="fgp"><label className="flab">Sandbox scenario</label>
                  <input className="fc" value={seller.scenarioId || 'SN019'} onChange={(e) => setSeller({ ...seller, scenarioId: e.target.value })} /></div>
                <div className="fgp" style={{ gridColumn: '1 / -1' }}><label className="flab">Business address</label>
                  <input className="fc" value={seller.address || ''} onChange={(e) => setSeller({ ...seller, address: e.target.value })} /></div>
                <div className="fgp"><label className="flab">Phone</label>
                  <input className="fc" value={seller.phone || ''} onChange={(e) => setSeller({ ...seller, phone: e.target.value })} /></div>
                <div className="fgp"><label className="flab">Email</label>
                  <input className="fc" value={seller.email || ''} onChange={(e) => setSeller({ ...seller, email: e.target.value })} /></div>
              </div>
              <div style={{ fontSize: 13, color: 'var(--mu)', marginBottom: 10 }}>
                The letterhead NTN B223032 is not sent. FBR rejects a non-numeric registration number. There is no field here for the security token.
              </div>
              <button className="btn b-p" disabled={busy} onClick={saveSeller}>Save seller profile</button>
            </div>
          </div>

          <div className="card">
            <div className="ch"><div className="ct">Service to HS code and rate</div></div>
            <div className="cp">
              <div className="fg fg3 mb14">
                <div className="fgp"><label className="flab">Service name</label>
                  <input className="fc" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
                <div className="fgp"><label className="flab">HS code</label>
                  <input className="fc" value={draft.hsCode} placeholder="0000.0000" onChange={(e) => setDraft({ ...draft, hsCode: e.target.value })} /></div>
                <div className="fgp"><label className="flab">Rate</label>
                  <input className="fc" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: e.target.value })} /></div>
                <div className="fgp"><label className="flab">Unit of measure</label>
                  <input className="fc" value={draft.uom} onChange={(e) => setDraft({ ...draft, uom: e.target.value })} /></div>
                <div className="fgp"><label className="flab">Sale type</label>
                  <select className="fc" value={draft.saleType} onChange={(e) => setDraft({ ...draft, saleType: e.target.value })}>
                    {[...new Set(saleTypes.map((s) => s.saleType))].map((name) => <option key={name}>{name}</option>)}
                  </select></div>
                <div className="fgp"><label className="flab">SRO schedule no.</label>
                  <input className="fc" value={draft.sroScheduleNo} onChange={(e) => setDraft({ ...draft, sroScheduleNo: e.target.value })} /></div>
                <div className="fgp"><label className="flab">SRO item serial</label>
                  <input className="fc" value={draft.sroItemSerialNo} onChange={(e) => setDraft({ ...draft, sroItemSerialNo: e.target.value })} /></div>
                <div className="fgp" style={{ justifyContent: 'flex-end' }}>
                  <label className="flab"><input type="checkbox" checked={draft.isDefault} onChange={(e) => setDraft({ ...draft, isDefault: e.target.checked })} /> Default for clients without a mapping</label>
                </div>
              </div>
              <button className="btn b-p" disabled={busy} onClick={saveService}>{editing ? 'Update service' : 'Add service'}</button>
              {editing && <button className="btn b-o" style={{ marginLeft: 8 }} onClick={() => { setEditing(null); setDraft(emptyService); }}>Cancel</button>}
              <div className="tw" style={{ marginTop: 14 }}>
                <table>
                  <thead><tr><th>Service</th><th>HS code</th><th>Rate</th><th>UoM</th><th>Sale type</th><th>SRO</th><th></th></tr></thead>
                  <tbody>
                    {services.map((s) => (
                      <tr key={s.id}>
                        <td>{s.name}{s.isDefault ? ' · default' : ''}</td>
                        <td style={{ fontFamily: 'monospace' }}>{s.hsCode}</td>
                        <td>{s.rate}</td>
                        <td>{s.uom}</td>
                        <td>{s.saleType}</td>
                        <td>{[s.sroScheduleNo, s.sroItemSerialNo].filter(Boolean).join(' / ') || '—'}</td>
                        <td>
                          <button className="btn b-o b-xs" onClick={() => { setEditing(s.id); setDraft({ ...s, sroScheduleNo: s.sroScheduleNo || '', sroItemSerialNo: s.sroItemSerialNo || '' }); }}>Edit</button>
                          <button className="btn b-r b-xs" style={{ marginLeft: 4 }} onClick={async () => {
                            try { await API.deleteFbrService(s.id); toast('Service removed'); await load(); }
                            catch (e) { toast(e.message); }
                          }}>Remove</button>
                        </td>
                      </tr>
                    ))}
                    {services.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 16, color: 'var(--mu)' }}>No service mapping yet. Submissions stay blocked until one has an HS code.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="ch"><div className="ct">Confirm these with your tax advisor</div></div>
            <div className="cp" style={{ fontSize: 13, lineHeight: 1.45 }}>
              {(status.notes || []).map((note) => (
                <div key={note.slice(0, 40)} style={{ padding: '8px 0', borderBottom: '1px solid var(--bd)' }}>{note}</div>
              ))}
            </div>
          </div>
        </>
      )}

      {showQueue && (
        <div className="card">
          <div className="ch"><div className="ct">Submission status</div>
            <button className="btn b-o b-xs" onClick={() => load().catch((e) => toast(e.message))}>Refresh</button>
          </div>
          <div className="tw">
            <table>
              <thead><tr><th>When</th><th>Local no.</th><th>Trip</th><th>Status</th><th>FBR invoice no.</th><th>Error</th><th></th></tr></thead>
              <tbody>
                {invoices.map((row) => {
                  const color = statusColor(row.status);
                  return (
                    <tr key={row.id}>
                      <td>{row.submittedAt ? String(row.submittedAt).slice(0, 16).replace('T', ' ') : String(row.createdAt).slice(0, 16).replace('T', ' ')}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: 13 }}>{row.localNumber}</td>
                      <td>{row.tripId || '—'}</td>
                      <td><span className="bdg" style={{ background: color.bg, color: color.fg }}>{row.status}{row.attemptCount ? ` · ${row.attemptCount}` : ''}</span></td>
                      <td style={{ fontFamily: 'monospace', fontSize: 13 }}>{row.fbrInvoiceNo || '—'}</td>
                      <td style={{ whiteSpace: 'normal', maxWidth: 280, fontSize: 13, color: '#991B1B' }}>{row.error || ''}</td>
                      <td>
                        {!row.fbrInvoiceNo && row.status !== 'submitting' && (
                          row.status === 'uncertain' && confirmId !== row.id
                            ? <button className="btn b-o b-xs" disabled={busy} onClick={() => setConfirmId(row.id)}>Resubmit…</button>
                            : row.status === 'uncertain'
                              ? <button className="btn b-am b-xs" disabled={busy} onClick={() => resubmit(row, true)}>I checked IRIS — resubmit</button>
                              : <button className="btn b-o b-xs" disabled={busy} onClick={() => resubmit(row, false)}>Resubmit</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {invoices.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--mu)' }}>No FBR invoices yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
