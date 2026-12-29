import { useEffect, useState } from 'react';
import * as API from '../api.js';
import { num } from '../lib/quickTrip.js';
import { tripWhtRate } from '../lib/tax.js';
import { TRIP_WORDS, readTripLang, urduLetters } from '../lib/tripWords.js';

const SIDES = { halt: ['clientHalting', 'vendorHalting'], weigh: ['weightStationCharges', 'vendorWeightStation'] };
const typed = n => (n ? String(n) : '');

/** Asked when a trip is marked Delivered. Waiting and weigh station are known only then, so the trip form does not ask for them. */
export default function DeliveredDialog({ trip, onClose, onDone }) {
  const [lang] = useState(readTripLang);
  const w = TRIP_WORDS[lang];
  const [on, setOn] = useState(() => Object.fromEntries(Object.entries(SIDES).map(([k, f]) => [k, f.some(x => trip[x] > 0)])));
  const [f, setF] = useState(() => Object.fromEntries(Object.values(SIDES).flat().map(k => [k, typed(trip[k])])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { urduLetters(lang); }, [lang]);

  const save = async () => {
    const want = {};
    for (const [k, fields] of Object.entries(SIDES)) {
      for (const x of fields) want[x] = on[k] ? Math.round(num(f[x])) : 0;
      if (on[k] && !fields.some(x => want[x])) { setError(w.writeAmount); return; }
    }
    setBusy(true); setError('');
    try {
      let r;
      if (Object.keys(want).some(k => want[k] !== (trip[k] || 0))) {
        // The saved trip is read again first, so that a change made by someone else meanwhile is kept.
        const t = (await API.fetchTrip(trip.id)).data;
        r = await API.updateTrip(trip.id, { ...t, ...want, haltingCharges: want.clientHalting, status: 'Delivered', whtPct: tripWhtRate(t), confirmDuplicate: true });
      } else r = await API.updateTripStatus(trip.id, 'Delivered');
      await onDone(r.data);
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  };

  const ask = (k, text) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <span style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--nv)' }}>{text}</span>
      <div role="group" aria-label={text} style={{ display: 'flex', border: '1px solid #B6C2D4', borderRadius: 12, overflow: 'hidden' }}>
        {[[false, w.no], [true, w.yes]].map(([v, t]) => <button key={t} type="button" aria-pressed={on[k] === v} disabled={busy} onClick={() => { setOn({ ...on, [k]: v }); setError(''); }}
          style={{ flex: 1, minHeight: 46, border: 0, cursor: 'pointer', fontSize: 15, fontWeight: 600, background: on[k] === v ? '#1B2A4A' : '#fff', color: on[k] === v ? '#fff' : '#1B2A4A' }}>{t}</button>)}
      </div>
      {on[k] && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 11 }}>
        {SIDES[k].map((x, i) => <label key={x} className="fgp" style={{ fontSize: 13.5, color: 'var(--mu)' }}>{i ? w.getsRs : w.paysRs}
          <input className="fc" dir="ltr" inputMode="numeric" autoComplete="off" style={{ fontSize: 16, height: 46 }} value={f[x]} disabled={busy} onChange={e => { setF({ ...f, [x]: e.target.value }); setError(''); }} /></label>)}
      </div>}
    </div>
  );

  return (
    <div className="mov"><div className="mod mod-sm" role="dialog" aria-modal="true" aria-label={w.delivered(trip.vehicle)} dir={lang === 'ur' ? 'rtl' : 'ltr'} lang={lang}
      style={{ fontFamily: "'DM Sans','Noto Naskh Arabic','Segoe UI',Tahoma,sans-serif" }}>
      <div className="mh" style={{ background: '#0D1A33', gap: 12 }}>
        <div><strong style={{ display: 'block', color: '#fff', fontSize: 18 }}>{w.delivered(trip.vehicle)}</strong><span style={{ color: '#D3DCEB', fontSize: 13.5 }}><bdi>{[trip.client, trip.route].filter(Boolean).join(', ')}</bdi></span></div>
        <button type="button" className="mx" aria-label={w.close} onClick={onClose} disabled={busy} style={{ width: 40, height: 40, flexShrink: 0 }}>×</button>
      </div>
      <div className="mb" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {ask('halt', w.waited)}
        {ask('weigh', w.weighed)}
        {error && <div role="alert" style={{ color: '#A11D26', fontSize: 14.5, fontWeight: 700 }}>{error}</div>}
        <button type="button" className="btn b-am" style={{ minHeight: 54, fontSize: 17, justifyContent: 'center' }} disabled={busy} autoFocus onClick={save}>{busy ? w.busy : w.saveDelivered}</button>
      </div>
    </div></div>
  );
}
