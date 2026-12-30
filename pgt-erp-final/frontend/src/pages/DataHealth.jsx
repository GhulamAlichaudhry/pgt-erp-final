import { useEffect, useState } from 'react';
import * as API from '../api.js';
import { ask } from '../lib/ask.jsx';

const pkr = n => 'Rs ' + Number(n || 0).toLocaleString('en-PK');
const muted = { fontSize: 12, color: 'var(--mu)' };
const row = { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '9px 0', borderTop: '1px solid var(--bd, #E2E8F0)' };
// After a change, the whole app reads its lists again so every page shows the same figures.
const reloadSoon = () => setTimeout(() => window.location.reload(), 1200);

/**
 * Trips the money received already covers in full, oldest first, per client.
 * Marking them Paid changes no balance and no profit: Paid trips are billed
 * the same as Delivered and Invoiced ones.
 */
export function PaidTripsCard({ toast, clientId = null, compact = false, initial = null }) {
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(!compact);
  useEffect(() => {
    if (initial) return;
    API.fetchPaidSuggestions(clientId).then(r => setRows(r.data || [])).catch(() => setRows([]));
  }, [clientId]);
  if (!rows || !rows.length) return null;
  const count = rows.reduce((s, r) => s + r.trips.length, 0);
  const mark = async list => {
    const ids = list.flatMap(r => r.trips.map(t => t.id));
    const who = list.length === 1 ? list[0].client : `${list.length} clients`;
    if (!(await ask(`Mark ${ids.length} trip${ids.length === 1 ? '' : 's'} of ${who} as Paid?\n\nThe money received already covers them in full, oldest first. Balances and profit stay the same.`,{yes:'Mark as Paid'}))) return;
    setBusy(true);
    try {
      const r = await API.markTripsPaid(ids);
      toast(`${r.marked} trip${r.marked === 1 ? '' : 's'} marked Paid${r.skipped ? `. ${r.skipped} had changed and were left as they were` : ''}`);
      reloadSoon();
    } catch (e) { toast('Error: ' + e.message); setBusy(false); }
  };
  if (compact && !open) {
    return (
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="cp" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <b>{count} trip{count === 1 ? ' is' : 's are'} already paid in full</b>
            <div style={muted}>The money received covers them, oldest first, but they are not marked Paid yet.</div>
          </div>
          <button className="btn b-o" onClick={() => setOpen(true)}>Show them</button>
        </div>
      </div>
    );
  }
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="ch">
        <div className="ct">Trips already paid in full ({count})</div>
        {rows.length > 1 && <button className="btn b-p" disabled={busy} onClick={() => mark(rows)}>Mark all {count} Paid</button>}
      </div>
      <div className="cp">
        <div style={{ ...muted, marginBottom: 6 }}>
          Each client's payments are matched to the opening balance first, then to trips from oldest to newest. These trips are fully covered. Marking them Paid changes no balance and no profit.
        </div>
        {rows.map(r => (
          <div key={r.clientId} style={row}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <b>{r.client}</b>
              <div style={muted}>{r.trips.length} trip{r.trips.length === 1 ? '' : 's'}, {pkr(r.total)}, from {r.trips[0].date} to {r.trips[r.trips.length - 1].date}</div>
            </div>
            <button className="btn b-o" disabled={busy} onClick={() => mark([r])}>Mark {r.trips.length} Paid</button>
          </div>
        ))}
        {compact && <button className="btn b-o" style={{ marginTop: 10 }} onClick={() => setOpen(false)}>Hide</button>}
      </div>
    </div>
  );
}

/** One group of look-alike names, with a merge for the Super Admin. */
function SimilarGroup({ kind, group, canMerge, toast, busy, setBusy }) {
  const [keep, setKeep] = useState(group.ids[0]);
  const keptName = group.names[group.ids.indexOf(keep)];
  const merge = async (id, name) => {
    const question = `Merge "${name}" into "${keptName}"?\n\n`
      + `All trips, payments and the opening balance of "${name}" move to "${keptName}", and "${name}" leaves the list. `
      + 'Company totals stay the same.\n\nThe app cannot undo a merge. Download a backup first (Settings > Backup) if you have not today.';
    if (!(await ask(question,{yes:'Merge',danger:true}))) return;
    setBusy(true);
    try {
      const r = kind === 'client' ? await API.mergeClient(id, keep) : await API.mergeVendor(id, keep);
      toast(`"${name}" merged into "${keptName}": ${r.moved.trips} trips and ${r.moved.payments} payments moved`);
      reloadSoon();
    } catch (e) { toast('Error: ' + e.message); setBusy(false); }
  };
  return (
    <div style={row}>
      <div style={{ flex: 1, minWidth: 220 }}>
        {group.names.map((n, i) => (
          <div key={group.ids[i]} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '3px 0' }}>
            {canMerge && <input type="radio" name={`keep-${kind}-${group.ids[0]}`} checked={keep === group.ids[i]} onChange={() => setKeep(group.ids[i])} title="Keep this name" />}
            <span style={{ fontWeight: keep === group.ids[i] && canMerge ? 700 : 500 }}>{n}</span>
            {canMerge && keep !== group.ids[i] && (
              <button className="btn b-o b-xs" disabled={busy} onClick={() => merge(group.ids[i], n)}>Merge into "{keptName}"</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Settings > Data check: everything that most likely needs fixing, in one place. */
export default function DataHealth({ toast, role, initial = null, paid = null }) {
  const [d, setD] = useState(initial);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const canMerge = role === 'Super Admin';
  useEffect(() => { if (!initial) API.fetchDataHealth().then(r => setD(r.data)).catch(e => setErr(e.message)); }, []);
  if (err) return <div className="card"><div className="cp">{err}</div></div>;
  if (!d) return <div className="card"><div className="cp" style={muted}>Checking your data…</div></div>;
  const groups = d.similarClients.length + d.similarVendors.length;
  const small = d.smallPayments.length + d.smallExpenses.length;
  const items = [
    ['Look-alike names', groups], ['Trips already paid', d.paidToMark.trips], ['Very small amounts', small],
    ['Trips with no builty', d.noBuilty.count], ['Advances with no deduction', d.advances.length],
  ];
  const nothing = items.every(([, n]) => !n);
  return (
    <div>
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="ch"><div className="ct">Data check</div></div>
        <div className="cp">
          <div style={{ ...muted, marginBottom: 10 }}>This page only reads. Nothing changes until you press a button and say yes.</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
            {items.map(([l, n]) => (
              <div key={l} style={{ padding: '10px 12px', borderRadius: 10, background: n ? '#FFFBEB' : '#F0FDF4', border: `1px solid ${n ? '#FDE68A' : '#BBF7D0'}` }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: n ? '#B45309' : '#166534' }}>{n}</div>
                <div style={{ fontSize: 12 }}>{l}</div>
              </div>
            ))}
          </div>
          {nothing && <div style={{ marginTop: 10, fontWeight: 700, color: '#166534' }}>Everything checked looks right.</div>}
        </div>
      </div>

      {role !== 'Report Viewer' && <PaidTripsCard toast={toast} initial={paid} />}

      {groups > 0 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="ch"><div className="ct">Look-alike names ({groups})</div></div>
          <div className="cp">
            <div style={muted}>
              These names differ only by dots, spaces, capitals, a title like Mr or M/S, or one letter.
              {canMerge ? ' Pick the name to keep, then merge the others into it one at a time.' : ' The Super Admin can merge them.'}
            </div>
            {[['client', 'Clients', d.similarClients], ['vendor', 'Vendors', d.similarVendors]].map(([kind, label, list]) => list.length > 0 && (
              <div key={kind} style={{ marginTop: 10 }}>
                <b>{label}</b>
                {list.map(g => <SimilarGroup key={g.ids.join('-')} kind={kind} group={g} canMerge={canMerge} toast={toast} busy={busy} setBusy={setBusy} />)}
              </div>
            ))}
          </div>
        </div>
      )}

      {small > 0 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="ch"><div className="ct">Very small amounts ({small})</div></div>
          <div className="cp">
            <div style={muted}>Amounts under Rs 100 are often a typing mistake. Open the client or vendor ledger, or Cash Flow, to correct one.</div>
            <div className="tw" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>Date</th><th>Where</th><th>For</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
                <tbody>
                  {d.smallPayments.map(p => <tr key={p.id}><td>{p.date}</td><td>{p.partyType === 'client' ? 'Client payment' : 'Vendor payment'}</td><td>{p.party}</td><td style={{ textAlign: 'right' }}>{pkr(p.amount)}</td></tr>)}
                  {d.smallExpenses.map(e => <tr key={'e' + e.id}><td>{e.date}</td><td>Cash Flow</td><td>{e.cat}{e.desc ? ` · ${e.desc}` : ''}</td><td style={{ textAlign: 'right' }}>{pkr(e.amt)}</td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {d.noBuilty.count > 0 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="ch"><div className="ct">Delivered trips with no builty number ({d.noBuilty.count})</div></div>
          <div className="cp">
            <div style={muted}>A builty number makes a trip easy to find, check and invoice. The newest are shown; edit a trip in the Log Book to add one.</div>
            <div className="tw" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>Date</th><th>Client</th><th>Vehicle</th><th>Status</th></tr></thead>
                <tbody>{d.noBuilty.recent.map(t => <tr key={t.id}><td>{t.date}</td><td>{t.client}</td><td>{t.vehicle}</td><td>{t.status}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {d.advances.length > 0 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="ch"><div className="ct">Advances bigger than salary, with no monthly deduction ({d.advances.length})</div></div>
          <div className="cp">
            <div style={muted}>Set a monthly deduction on the staff member in Staff & Payroll if part of each salary should repay the advance.</div>
            <div className="tw" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>Staff</th><th style={{ textAlign: 'right' }}>Advance owed</th><th style={{ textAlign: 'right' }}>Monthly salary</th></tr></thead>
                <tbody>{d.advances.map(s => <tr key={s.id}><td>{s.name}</td><td style={{ textAlign: 'right' }}>{pkr(s.advance)}</td><td style={{ textAlign: 'right' }}>{pkr(s.salary)}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
