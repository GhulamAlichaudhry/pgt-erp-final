import { useMemo, useState } from 'react';
import * as API from '../api.js';

// Cash Flow for a limited user: they add money paid out under the heads they were given,
// and see the entries under those heads only. No balance, no other heads, no edit or delete.

const pkr = n => 'Rs ' + Number(n || 0).toLocaleString('en-PK');
const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const MONTHS = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = m => `${MONTHS[parseInt(m.slice(5, 7))]} ${m.slice(0, 4)}`;
const blank = heads => ({ date: todayIso(), cat: heads[0] || '', desc: '', amt: '', bank: '' });

export default function LimitedCashPage({ heads = [], expenses = [], setExpenses, toast }) {
  const [f, setF] = useState(() => blank(heads));
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));

  const mine = expenses.filter(e => heads.includes(e.cat));
  const months = useMemo(() => [...new Set([todayIso().slice(0, 7), ...mine.map(e => String(e.date || '').slice(0, 7))])]
    .filter(Boolean).sort().reverse(), [mine.length]);
  const rows = mine.filter(e => String(e.date || '').startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.id || 0) - (a.id || 0));
  const total = rows.reduce((s, e) => s + (e.type === 'in' ? -e.amt : e.amt), 0);

  const save = async () => {
    const amt = parseInt(f.amt) || 0;
    if (!f.date) return toast('Choose the date');
    if (!heads.includes(f.cat)) return toast('Choose the head');
    if (!f.desc.trim()) return toast('Write what it was for');
    if (amt <= 0) return toast('Write an amount above zero');
    setBusy(true);
    try {
      const r = await API.createExpense({ date: f.date, cat: f.cat, desc: f.desc.trim(), amt, type: 'out', bank: f.bank.trim() });
      if (r?.data) setExpenses(p => [...p, r.data]);
      toast(`Saved: ${f.cat}, ${pkr(amt)}`);
      setF(p => ({ ...blank(heads), date: p.date, cat: p.cat, bank: p.bank }));
      setMonth(f.date.slice(0, 7));
    } catch (e) {
      if (e?.message) toast(e.message);
    } finally { setBusy(false); }
  };

  return (
    <div>
      <div className="card mb14">
        <div className="ch"><div className="ct">Add an expense</div></div>
        <div className="cp">
          <div className="fg fg2 mb14">
            <div className="fgp"><label className="flab" htmlFor="lc-date">Date *</label>
              <input id="lc-date" className="fc" type="date" value={f.date} max={todayIso()} onChange={e => set('date', e.target.value)} /></div>
            <div className="fgp"><label className="flab" htmlFor="lc-head">Head *</label>
              <select id="lc-head" className="fc" value={f.cat} onChange={e => set('cat', e.target.value)}>
                {heads.map(h => <option key={h}>{h}</option>)}
              </select></div>
            <div className="fgp" style={{ gridColumn: '1/-1' }}><label className="flab" htmlFor="lc-desc">What it was for *</label>
              <input id="lc-desc" className="fc" placeholder="e.g. Tea and lunch for guests" value={f.desc} onChange={e => set('desc', e.target.value)} /></div>
            <div className="fgp"><label className="flab" htmlFor="lc-amt">Amount, Rs *</label>
              <input id="lc-amt" className="fc" type="number" min="1" inputMode="numeric" value={f.amt} onChange={e => set('amt', e.target.value)} /></div>
            <div className="fgp"><label className="flab" htmlFor="lc-bank">Paid from</label>
              <input id="lc-bank" className="fc" placeholder="Cash or bank account" value={f.bank} onChange={e => set('bank', e.target.value)} /></div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn b-p" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save entry'}</button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="ch" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="ct">Entries</div>
          <select className="fc" style={{ width: 'auto' }} aria-label="Month" value={month} onChange={e => setMonth(e.target.value)}>
            {months.map(m => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </div>
        {rows.length === 0 ? (
          <div className="cp" style={{ color: 'var(--mu)' }}>No entries in {monthName(month)} yet.</div>
        ) : (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Head</th><th>What it was for</th><th>Paid from</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>
              {rows.map(e => (
                <tr key={e.id}>
                  <td>{e.date}</td><td>{e.cat}</td><td>{e.desc}</td><td>{e.bank || '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{pkr(e.amt)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={4} style={{ fontWeight: 700 }}>Total for {monthName(month)}</td><td style={{ textAlign: 'right', fontWeight: 800 }}>{pkr(total)}</td></tr></tfoot>
          </table></div>
        )}
      </div>
    </div>
  );
}
