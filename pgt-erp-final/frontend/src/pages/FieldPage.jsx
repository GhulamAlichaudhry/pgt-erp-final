import { useEffect, useState } from 'react';
import * as API from '../api.js';
import DeliveredDialog from './DeliveredDialog.jsx';

const pkr = n => n == null ? '—' : 'Rs ' + Number(n).toLocaleString('en-PK');

export default function FieldPage({ toast, canChange = false }) {
  const [arriving, setArriving] = useState(null);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('In Transit');
  const [busy, setBusy] = useState(null);
  const [docs, setDocs] = useState({});

  const load = async (next = status) => {
    const r = await API.fetchTrips({ status: next, limit: '30', offset: '0' });
    setRows(r.data || []);
    setTotal(r.total ?? (r.data || []).length);
  };

  useEffect(() => { load(status).catch(e => toast(e.message)); }, [status]);

  const setTripStatus = async (trip, next) => {
    setBusy(trip.id);
    try {
      await API.updateTripStatus(trip.id, next);
      toast(`${trip.vehicle} marked ${next}`);
      await load();
    } catch (e) { toast(e.message); }
    finally { setBusy(null); }
  };

  const onFile = async (trip, file) => {
    if (!file) return;
    if (file.size > 1_500_000) { toast('Photo must be under 1.5 MB'); return; }
    const dataBase64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(new Error('Could not read photo'));
      reader.readAsDataURL(file);
    });
    setBusy(trip.id);
    try {
      await API.uploadTripDocument(trip.id, { filename: file.name, mime: file.type || 'image/jpeg', kind: 'builty', dataBase64 });
      const list = await API.fetchTripDocuments(trip.id);
      setDocs(d => ({ ...d, [trip.id]: list.data || [] }));
      toast('Builty photo saved');
    } catch (e) { toast(e.message); }
    finally { setBusy(null); }
  };

  const register = async (trip) => {
    setBusy(trip.id);
    try {
      const r = await API.registerTripInvoice(trip.id);
      const inv = r.data;
      if (inv?.fbrInvoiceNo) toast(`FBR invoice ${inv.fbrInvoiceNo}`);
      else if (inv?.status === 'queued') toast(inv.error || 'FBR could not be reached. The invoice is queued and was not posted twice.');
      else if (inv?.status === 'uncertain') toast(inv.error || 'Check IRIS before trying again. FBR may already have this invoice.');
      else toast(inv?.error || 'Saved as a local draft. FBR is not configured.');
    } catch (e) { toast(e.message); }
    finally { setBusy(null); }
  };

  return (
    <div>
      <div className="fstrip" style={{ flexWrap: 'wrap', gap: 8 }}>
        {['Booked', 'In Transit', 'Delivered'].map(s => (
          <button key={s} className={`btn ${status === s ? 'b-p' : 'b-o'}`} onClick={() => setStatus(s)}>{s}</button>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--mu)' }}>{total} trips</span>
      </div>
      <div className="card"><div className="tw">
        <table>
          <thead>
            <tr><th>Date</th><th>Vehicle</th><th>Client</th><th>Route</th><th>Freight</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map(t => (
              <tr key={t.id}>
                <td>{t.date}</td>
                <td>{t.vehicle}</td>
                <td>{t.client}</td>
                <td>{t.route}</td>
                <td>{pkr(t.cFreight)}</td>
                <td>{t.status}</td>
                <td><div style={{ display: 'flex', gap: 6 }}>
                  {t.status !== 'In Transit' && <button className="btn b-o b-xs" disabled={busy === t.id} onClick={() => setTripStatus(t, 'In Transit')}>On road</button>}
                  {t.status !== 'Delivered' && <button className="btn b-p b-xs" disabled={busy === t.id} onClick={() => (canChange ? setArriving(t) : setTripStatus(t, 'Delivered'))}>Delivered</button>}
                  <label className="btn b-o b-xs" style={{ cursor: 'pointer' }}>
                    Builty photo
                    <input type="file" accept="image/*" hidden onChange={e => onFile(t, e.target.files?.[0])} />
                  </label>
                  {t.isGSTInvoice && <button className="btn b-o b-xs" disabled={busy === t.id} onClick={() => register(t)}>FBR invoice</button>}
                  {(docs[t.id] || []).length > 0 && <span style={{ fontSize: 13 }}>{docs[t.id].length} file(s)</span>}
                </div></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20 }}>No trips in this status.</td></tr>}
          </tbody>
        </table>
      </div></div>
      {arriving && <DeliveredDialog trip={arriving} onClose={() => setArriving(null)} onDone={async t => { toast(`${t.vehicle} marked Delivered`); await load(); }} />}
    </div>
  );
}
