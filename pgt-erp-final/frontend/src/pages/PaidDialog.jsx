import { useEffect, useState } from 'react';
import * as API from '../api.js';
import { BILLED_STATUSES, tripClientBilled } from '../lib/balances.js';

const pkr = n => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-PK')}`;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

/** Asked when a trip is marked Paid, so the money received is never forgotten. */
export default function PaidDialog({ trip, client, banks = [], onClose, onDone }) {
  const billed = tripClientBilled(trip);
  // What the client owes once this trip is on the account.
  const owes = (client?.balance || 0) + (BILLED_STATUSES.includes(trip.status) ? 0 : billed);
  const [f, setF] = useState({ date: today(), amount: String(billed || ''), bank: '', method: 'Online Transfer', ref: `Trip ${trip.builty || trip.id}` });
  const [recent, setRecent] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!client?.id) return undefined;
    let live = true;
    API.fetchClientPayments(client.id).then(r => { if (live) setRecent((r.data || []).slice(0, 3)); }).catch(() => {});
    return () => { live = false; };
  }, [client?.id]);

  const send = async withPayment => {
    const amount = Math.round(Number(f.amount));
    if (withPayment && !(amount > 0)) { setError('Enter the amount received.'); return; }
    if (withPayment && !f.bank.trim() && f.method !== 'Cash') { setError('Choose the bank that received the money.'); return; }
    setBusy(true); setError('');
    try {
      await API.updateTripStatus(trip.id, 'Paid', withPayment ? { ...f, amount, bank: f.bank.trim() } : undefined);
      await onDone(withPayment ? amount : 0);
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <div className="mov"><div className="mod mod-sm" role="dialog" aria-modal="true" aria-label="Mark trip as Paid">
      <div className="mh"><span className="mt">Mark trip as Paid</span><button type="button" className="mx" aria-label="Close" onClick={onClose} disabled={busy}>×</button></div>
      <div className="mb">
        <div style={{ background: 'var(--bg)', borderRadius: 12, padding: '12px 14px', marginBottom: 14, fontSize: 13, lineHeight: 1.6 }}>
          <strong style={{ color: 'var(--nv)', fontSize: 14 }}>{trip.client}</strong><br />
          {trip.vehicle} · {trip.route} · {trip.date}<br />
          Trip bill <strong>{pkr(billed)}</strong> · {owes < 0 ? <>Client has paid <strong>{pkr(-owes)}</strong> in advance</> : <>Client owes <strong>{pkr(owes)}</strong></>}
        </div>
        {owes < billed && <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', borderRadius: 10, padding: '9px 12px', fontSize: 12.5, marginBottom: 14 }}>
          This client owes less than this trip’s bill, so the payment may already be recorded. Check the last payments below first.
        </div>}
        <div className="fg" style={{ gap: 11 }}>
          <div className="fg fg2">
            <div className="fgp"><label className="flab" htmlFor="pd-amt">Amount received (Rs) *</label><input id="pd-amt" className="fc" type="number" min="1" value={f.amount} onChange={e => set('amount', e.target.value)} /></div>
            <div className="fgp"><label className="flab" htmlFor="pd-date">Date received</label><input id="pd-date" className="fc" type="date" value={f.date} onChange={e => set('date', e.target.value)} /></div>
          </div>
          <div className="fg fg2">
            <div className="fgp"><label className="flab" htmlFor="pd-how">Method</label>
              <select id="pd-how" className="fc" value={f.method} onChange={e => set('method', e.target.value)}>{['Online Transfer', 'Cash', 'Cheque', 'RTGS'].map(m => <option key={m}>{m}</option>)}</select></div>
            <div className="fgp"><label className="flab" htmlFor="pd-bank">Bank</label><input id="pd-bank" className="fc" list="pd-banks" placeholder="Choose or type" value={f.bank} onChange={e => set('bank', e.target.value)} /><datalist id="pd-banks">{banks.map(b => <option key={b} value={b} />)}</datalist></div>
          </div>
          <div className="fgp"><label className="flab" htmlFor="pd-ref">Reference</label><input id="pd-ref" className="fc" value={f.ref} onChange={e => set('ref', e.target.value)} /></div>
        </div>
        {recent.length > 0 && <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--mu)' }}>
          <div style={{ fontWeight: 700, color: 'var(--nv)', marginBottom: 4 }}>Last payments from this client</div>
          {recent.map(p => <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '4px 0' }}><span>{p.date}{p.ref ? ` · ${p.ref}` : ''}</span><strong>{pkr(p.amount)}</strong></div>)}
        </div>}
        {error && <div role="alert" style={{ marginTop: 12, color: '#B91C1C', fontSize: 13, fontWeight: 600 }}>{error}</div>}
      </div>
      <div className="mft" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn b-o" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn b-o" onClick={() => send(false)} disabled={busy}>Payment already recorded</button>
        <button type="button" className="btn b-am" onClick={() => send(true)} disabled={busy}>{busy ? 'Saving…' : 'Save payment and mark Paid'}</button>
      </div>
    </div></div>
  );
}
