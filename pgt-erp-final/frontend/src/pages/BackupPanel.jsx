import { useEffect, useState } from 'react';
import * as API from '../api.js';

const when = d => new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const size = n => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Automatic daily copies of the data, kept by the server. */
export default function BackupPanel({ toast }) {
  const [list, setList] = useState(null);
  const [emailing, setEmailing] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = () => API.fetchBackups().then(r => { setList(r.data || []); setEmailing(!!r.emailing); setError(''); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);

  const download = async row => {
    setBusy(row.id);
    try { await API.downloadBackup(row); } catch (e) { toast('Error: ' + e.message); } finally { setBusy(''); }
  };
  const makeNow = async () => {
    setBusy('new');
    try { const r = await API.makeBackup(); await API.downloadBackup(r.data); toast('Backup saved and downloaded'); await load(); } catch (e) { toast('Error: ' + e.message); } finally { setBusy(''); }
  };
  const daily = list?.find(r => r.kind === 'daily');
  const late = list && (!daily || Date.now() - new Date(daily.createdAt) > 36 * 3600 * 1000);

  return (
    <div className="card" style={{ maxWidth: 680, marginBottom: 14 }}>
      <div className="ch" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div><div className="ct sf">Automatic daily backup</div><div style={{ fontSize: 12, color: 'var(--mu)', marginTop: 2 }}>Saved every night. The last 14 days and 6 months are kept.</div></div>
        <button type="button" className="btn b-am" disabled={!!busy} onClick={makeNow}>{busy === 'new' ? 'Making backup…' : 'Back up now and download'}</button>
      </div>
      <div className="cp">
        {error && <div role="alert" style={{ color: '#B91C1C', fontSize: 13, marginBottom: 10 }}>{error}</div>}
        {!list && !error && <div style={{ color: 'var(--mu)', fontSize: 13 }}>Loading…</div>}
        {late && <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', borderRadius: 10, padding: '9px 12px', fontSize: 13, marginBottom: 10 }}>No automatic backup in the last day and a half. After an update, the first one is made within a few minutes.</div>}
        {list?.map(r => (
          <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--bd)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--nv)' }}>{when(r.createdAt)}{r.kind === 'manual' ? ' · made by hand' : ''}</div>
              <div style={{ fontSize: 12, color: 'var(--mu)' }}>{r.counts.trip} trips, {r.counts.client} clients, {r.counts.payment} payments, {r.counts.expense} expenses · {size(r.size)}</div>
            </div>
            <button type="button" className="btn b-o b-sm" disabled={!!busy} onClick={() => download(r)}>{busy === r.id ? 'Downloading…' : 'Download'}</button>
          </div>
        ))}
        <p style={{ fontSize: 12.5, color: 'var(--mu)', lineHeight: 1.6, marginTop: 12 }}>
          Download one copy each week and keep it outside this system. {emailing ? 'Each daily copy is also sent by email. ' : ''}Builty photos and passwords are not in these files, so keep Railway’s own database backup as well.
        </p>
      </div>
    </div>
  );
}
