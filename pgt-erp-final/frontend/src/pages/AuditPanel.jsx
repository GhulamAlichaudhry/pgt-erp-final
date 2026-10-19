import { useEffect, useState } from 'react';
import * as API from '../api.js';

export default function AuditPanel({ toast }) {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const limit = 40;

  const load = async (nextOffset = offset) => {
    try {
      const r = await API.fetchAudit({ limit: String(limit), offset: String(nextOffset) });
      setRows(r.data || []);
      setTotal(r.total || 0);
      setOffset(nextOffset);
    } catch (e) { toast(e.message); }
  };

  useEffect(() => { load(0); }, []);

  return (
    <div className="card">
      <div className="ch"><div className="ct">Audit trail</div></div>
      <div className="cp">
        <div style={{ fontSize: 12, color: 'var(--mu)', marginBottom: 10 }}>
          {total} recorded changes. A reset keeps this history.
        </div>
        <div className="tw">
          <table>
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Table</th><th>Record</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td>{r.createdAt ? new Date(r.createdAt).toLocaleString('en-PK') : ''}</td>
                  <td>{r.user || '—'}</td>
                  <td>{r.action}</td>
                  <td>{r.table}</td>
                  <td>{r.recordId}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 16 }}>No audit rows yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button className="btn b-o" disabled={offset === 0} onClick={() => load(Math.max(0, offset - limit))}>Previous</button>
          <button className="btn b-o" disabled={offset + limit >= total} onClick={() => load(offset + limit)}>Next</button>
        </div>
      </div>
    </div>
  );
}
