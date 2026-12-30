import { useEffect, useState } from 'react';
import * as API from '../api.js';
import { ask } from '../lib/ask.jsx';

export { AskPgt } from './AskPanel.jsx';

const pkr = (n) => {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '-' : '';
  const body = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}Rs ${body}`;
};

function BriefingBody({ summary }) {
  if (!summary) return null;
  const buckets = summary.overdue?.buckets || {};
  return (
    <div style={{ display: 'grid', gap: 8, fontSize: 13 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 8 }}>
        {[
          ['Yesterday trips', summary.trips?.count],
          ['Revenue', pkr(summary.trips?.revenue)],
          ['Profit', pkr(summary.trips?.profit)],
          ['New receivables', pkr(summary.newReceivables?.amount)],
          ['Cash', pkr(summary.cash?.position)],
          ['Payables', pkr(summary.payables?.total)],
        ].map(([label, value]) => (
          <div key={label} style={{ background: '#F8FAFC', borderRadius: 8, padding: '8px 10px' }}>
            <div style={{ fontSize: 13, color: '#64748B', fontWeight: 700 }}>{label}</div>
            <div style={{ fontWeight: 800, color: 'var(--nv)' }}>{value}</div>
          </div>
        ))}
      </div>
      <div>
        Aging {pkr(buckets['0-30'])} · 31–60 {pkr(buckets['31-60'])} · 61–90 {pkr(buckets['61-90'])} · 90+ {pkr(buckets['90+'])}
      </div>
      <div>FBR failed {summary.fbr?.failed || 0} · queued {summary.fbr?.queued || 0} · uncertain {summary.fbr?.uncertain || 0}</div>
      {(summary.assets?.attention || []).length > 0 && (
        <div>Assets needing attention: {summary.assets.attention.map(a => `${a.name} (${a.why})`).join(', ')}</div>
      )}
      {(summary.anomalies?.lowMargin || []).length > 0 && (
        <div>Low-margin: {summary.anomalies.lowMargin.map(t => `#${t.id} ${t.marginPct}%`).join(', ')}</div>
      )}
      {(summary.anomalies?.duplicates || []).length > 0 && (
        <div>Possible duplicates: {summary.anomalies.duplicates.map(t => `#${t.id} ${t.vehicle}`).join(', ')}</div>
      )}
      {(summary.alerts || []).map(alert => (
        <div key={alert.kind} style={{ background: '#FFFBEB', borderLeft: '3px solid #C77700', padding: '6px 8px', borderRadius: 6 }}>{alert.message}</div>
      ))}
    </div>
  );
}

export function BriefingCard({ userRole }) {
  const [latest, setLatest] = useState(null);
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canGenerate = userRole === 'Super Admin' || userRole === 'Manager Finance';

  const load = () => {
    API.fetchBriefingLatest().then(res => setLatest(res.data || null)).catch(() => setLatest(null));
    API.fetchBriefingHistory().then(res => setHistory(res.data || [])).catch(() => setHistory([]));
  };

  useEffect(() => { load(); }, []);

  const generate = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await API.generateBriefing();
      setPicked(null);
      setLatest({ date: res.data?.date, summary: res.data?.summary });
      load();
    } catch (err) {
      setError(err.message || 'Could not build the briefing');
    } finally {
      setBusy(false);
    }
  };

  const shown = picked || latest;

  return (
    <div style={{ background: '#fff', border: '1px solid var(--bd)', borderRadius: 13, marginBottom: 14, overflow: 'hidden' }}>
      <div style={{ background: 'linear-gradient(135deg,#1B2A4A,#243558)', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontFamily: "'Sora',sans-serif", fontWeight: 800, color: '#fff', fontSize: 13 }}>Today&apos;s Briefing</div>
          <div style={{ fontSize: 13, color: '#FFFFFF99' }}>{shown?.date ? `For ${shown.date}` : 'Morning summary for the owner'} · read-only</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn b-o b-xs" onClick={() => setShowHistory(v => !v)}>{showHistory ? 'Hide history' : 'History'}</button>
          {canGenerate && <button type="button" className="btn b-p b-xs" onClick={generate} disabled={busy}>{busy ? 'Building…' : 'Refresh'}</button>}
        </div>
      </div>
      <div style={{ padding: '12px 16px' }}>
        {error && <div style={{ color: '#DC2626', fontSize: 13, marginBottom: 8 }}>{error}</div>}
        {shown?.summary ? <BriefingBody summary={shown.summary} /> : (
          <div style={{ fontSize: 13, color: '#64748B' }}>No briefing stored yet. The morning job writes one after the configured hour, or a finance manager can refresh it.</div>
        )}
        {showHistory && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {history.length === 0 && <div style={{ fontSize: 13, color: '#64748B' }}>No earlier briefings.</div>}
            {history.map(row => (
              <button key={row.id || row.date} type="button" onClick={() => setPicked(row)} style={{ textAlign: 'left', background: picked?.date === row.date ? '#EFF6FF' : '#F8FAFC', border: '1px solid var(--bd)', borderRadius: 8, padding: '6px 8px', cursor: 'pointer', fontFamily: 'inherit' }}>
                <strong>{row.date}</strong>
                <span style={{ color: '#64748B', fontSize: 13, marginLeft: 8 }}>{row.summary?.trips?.count ?? '—'} trips · {pkr(row.summary?.trips?.revenue)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AgentKeysPanel({ toast }) {
  const [keys, setKeys] = useState([]);
  const [name, setName] = useState('');
  const [secret, setSecret] = useState('');
  const [rules, setRules] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    API.fetchAgentKeys().then(res => setKeys(res.data || [])).catch(err => setError(err.message));
    API.fetchAlertRules().then(res => setRules(res.data || [])).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const create = async () => {
    setError('');
    try {
      const res = await API.createAgentKey(name.trim());
      setSecret(res.data?.secret || '');
      setName('');
      load();
      toast?.('API key created. Copy it now — it is shown once.');
    } catch (err) {
      setError(err.message);
    }
  };

  const revoke = async (id) => {
    if (!(await ask('Revoke this key?\n\nThe owner bot will stop working until a new key is created.',{yes:'Revoke key',danger:true}))) return;
    try {
      await API.revokeAgentKey(id);
      if (secret) setSecret('');
      load();
      toast?.('Key revoked');
    } catch (err) {
      setError(err.message);
    }
  };

  const rule = (kind) => (rules || []).find(item => item.kind === kind) || { kind, threshold: 0, enabled: false };
  const setRule = (kind, patch) => {
    setRules(prev => (prev || []).map(item => item.kind === kind ? { ...item, ...patch } : item));
  };

  const saveRules = async () => {
    try {
      const res = await API.saveAlertRules(rules);
      setRules(res.data || rules);
      toast?.('Alert rules saved');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ background: '#fff', border: '1px solid var(--bd)', borderRadius: 12, padding: 16 }}>
        <div style={{ fontWeight: 800, color: 'var(--nv)', marginBottom: 4 }}>Read-only API keys</div>
        <div style={{ fontSize: 13, color: '#64748B', marginBottom: 12 }}>
          Keys are for the owner&apos;s external assistant. They can only read reports (the Report Viewer role). The secret is stored hashed and shown once.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input className="fc" style={{ maxWidth: 280 }} placeholder="Key name, e.g. Owner WhatsApp bot" value={name} onChange={e => setName(e.target.value)} />
          <button type="button" className="btn b-p" onClick={create} disabled={name.trim().length < 2}>Create key</button>
        </div>
        {secret && (
          <div style={{ marginTop: 12, background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 8, padding: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Copy this key now. It will not be shown again.</div>
            <code style={{ wordBreak: 'break-all', fontSize: 13 }}>{secret}</code>
            <div style={{ marginTop: 8 }}>
              <button type="button" className="btn b-o b-xs" onClick={() => navigator.clipboard?.writeText(secret).then(() => toast?.('Copied'))}>Copy</button>
            </div>
          </div>
        )}
        {error && <div style={{ color: '#DC2626', fontSize: 13, marginTop: 8 }}>{error}</div>}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 14, fontSize: 13 }}>
          <thead>
            <tr>{['Name', 'Prefix', 'Role', 'Last used', ''].map(h => <th key={h} style={{ textAlign: 'left', padding: '6px 4px', borderBottom: '1px solid var(--bd)' }}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {keys.map(key => (
              <tr key={key.id}>
                <td style={{ padding: '6px 4px' }}>{key.name}</td>
                <td style={{ padding: '6px 4px', fontFamily: 'monospace' }}>{key.keyPrefix}…</td>
                <td style={{ padding: '6px 4px' }}>{key.role}</td>
                <td style={{ padding: '6px 4px' }}>{key.revokedAt ? 'Revoked' : (key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString('en-PK') : 'Never')}</td>
                <td style={{ padding: '6px 4px' }}>{!key.revokedAt && <button type="button" className="btn b-o b-xs" onClick={() => revoke(key.id)}>Revoke</button>}</td>
              </tr>
            ))}
            {keys.length === 0 && <tr><td colSpan={5} style={{ padding: 8, color: '#64748B' }}>No keys yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {rules && (
        <div style={{ background: '#fff', border: '1px solid var(--bd)', borderRadius: 12, padding: 16 }}>
          <div style={{ fontWeight: 800, color: 'var(--nv)', marginBottom: 8 }}>Live alert rules</div>
          <div style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
            <label style={{ fontSize: 13 }}>Overdue more than (days)
              <input className="fc" type="number" value={rule('overdue_days').threshold} onChange={e => setRule('overdue_days', { threshold: Number(e.target.value) })} />
            </label>
            <label style={{ fontSize: 13 }}>Asset reminders: how many days before the date
              <input className="fc" type="number" value={rule('maintenance_due').threshold} onChange={e => setRule('maintenance_due', { threshold: Number(e.target.value) })} />
            </label>
            <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={!!rule('cash_below').enabled} onChange={e => setRule('cash_below', { enabled: e.target.checked })} />
              Alert when cash is below
            </label>
            <input className="fc" type="number" value={rule('cash_below').threshold} onChange={e => setRule('cash_below', { threshold: Number(e.target.value) })} />
            <button type="button" className="btn b-p" onClick={saveRules}>Save rules</button>
          </div>
        </div>
      )}
    </div>
  );
}
