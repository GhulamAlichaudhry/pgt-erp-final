import { useEffect, useRef, useState } from 'react';
import * as API from '../api.js';
import { ask } from '../lib/ask.jsx';
import { advanceFor, likelyEarlier, monthDays, monthKey, monthLabel, monthsText, shiftMonth } from '../lib/payrollMonth.js';

const pkr = n => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-PK')}`;
const day = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
export const karachiToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** One printed sheet for a payroll, before it is saved or from the saved slips. */
export function payrollSheet(rows, total) {
  const cell = v => (v ? pkr(v) : '—');
  return `<table><thead><tr><th>Emp ID</th><th>Name</th><th>Position</th><th class="r">Gross</th><th class="r">Advance Ded.</th><th class="r">Other Ded.</th><th class="r">Net Pay</th><th>Bank</th></tr></thead><tbody>
    ${rows.map(e => `<tr><td>${esc(e.staffId)}</td><td><strong>${esc(e.name)}</strong></td><td>${esc(e.position)}</td><td class="r">${pkr(e.gross)}</td><td class="r am">${cell(e.advanceDeducted)}</td><td class="r">${cell(e.otherDeduction)}</td><td class="r gn"><strong>${pkr(e.net)}</strong></td><td>${esc(e.bank || 'Cash')}</td></tr>`).join('')}
    <tr class="tot"><td colspan="3">TOTAL</td><td class="r">${pkr(total.gross)}</td><td class="r">${pkr(total.advances)}</td><td class="r">${pkr(total.other)}</td><td class="r">${pkr(total.net)}</td><td></td></tr></tbody></table>`;
}
export const payrollTotals = rows => rows.reduce((t, r) => ({ gross: t.gross + r.gross, advances: t.advances + r.advanceDeducted, other: t.other + r.otherDeduction, net: t.net + r.net }), { gross: 0, advances: 0, other: 0, net: 0 });

const note = (bg, line, ink) => ({ background: bg, border: `1px solid ${line}`, color: ink, borderRadius: 10, padding: '9px 12px', fontSize: 12.5, lineHeight: 1.55, marginBottom: 12 });
const AMBER = note('#FFFBEB', '#FDE68A', '#92400E');
const RED = note('#FEF2F2', '#FECACA', '#991B1B');
const BLUE = note('#EFF6FF', '#BFDBFE', '#1E3A8A');

const typedSum = list => list.reduce((s, e) => s + (e.amt || 0), 0);

/** Every month without a payroll, with what is already recorded for it, so nobody pays a month twice. */
export function PayrollGaps({ gaps, onRun, onOpen }) {
  const none = gaps.filter(g => !g.maybe);
  return (
    <div role="status" style={{ ...AMBER, borderRadius: 12, padding: '12px 14px', fontSize: 13, marginBottom: 14 }}>
      <strong>{none.length ? `Payroll was not run for ${monthsText(none.map(g => g.ym))}.` : 'One payroll may be saved under the wrong month.'}</strong>
      {none.length > 0 && ' Until you run it, the profit uses the salaries on the staff list. Check what is already recorded before you run a month.'}
      {gaps.map(g => {
        const typed = typedSum(g.typed);
        return (
          <div key={g.ym} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, borderTop: '1px solid #FDE68A', marginTop: 9, paddingTop: 9 }}>
            <div style={{ flex: '1 1 230px' }}><strong>{monthLabel(g.ym)}:</strong>{' '}
              {g.maybe ? `probably saved as ${g.maybe.month} (${pkr(g.maybe.gross)}, paid on ${day(g.maybe.date)}). Do not run it again.`
                : typed ? `${pkr(typed)} typed by hand in Cash Flow${g.typed.length === 1 ? ` on ${day(g.typed[0].date)}` : ` in ${g.typed.length} entries`}`
                  : 'no salaries recorded'}</div>
            {g.maybe ? <button type="button" className="btn b-o b-sm" onClick={() => onOpen(g.maybe)}>Open {g.maybe.month}</button>
              : <button type="button" className="btn b-am b-sm" onClick={() => onRun(g.ym)}>Run {monthLabel(g.ym)}</button>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Runs payroll for this month, or for a past month that was missed.
 * Every amount can be corrected, because an advance may be taken back in parts
 * and salaries or staff may have been different in a past month.
 */
export default function PayrollDialog({ payroll, startMonth, missing = [], canRun, onClose, onDone, toast, printHTML, downloadCSV }) {
  const today = karachiToday();
  const thisMonth = today.slice(0, 7);
  const [ym, setYm] = useState(startMonth || thisMonth);
  const [date, setDate] = useState('');
  const [dateBox, setDateBox] = useState('');  // what is being typed; used once it is a possible date
  const [plan, setPlan] = useState(null);
  const [edits, setEdits] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ticket = useRef(0);
  const past = ym < thisMonth;
  const doneMonths = new Set(payroll.map(r => monthKey(r.month)));
  const months = Array.from({ length: 13 }, (_, i) => shiftMonth(thisMonth, -i));
  if (!months.includes(ym)) months.push(ym);

  // The paid date decides which advances existed at that time, so a new date asks again.
  useEffect(() => {
    if (plan?.ym === ym && plan.date === date) return;
    const mine = ++ticket.current;
    setError('');
    API.previewPayroll(ym, date).then(r => {
      if (mine !== ticket.current) return;
      setPlan(r.data);
      if (!date) { setDate(r.data.date); setDateBox(r.data.date); }
    }).catch(e => { if (mine === ticket.current) { setPlan(null); setError(e.message); } });
  }, [ym, date]);

  const changeMonth = v => { ticket.current += 1; setPlan(null); setEdits({}); setDate(''); setDateBox(''); setYm(v); };
  const changeDate = v => { setDateBox(v); if (v >= monthDays(ym).from && v <= today) setDate(v); };
  const edit = (id, k, v) => setEdits(p => ({ ...p, [id]: { ...p[id], [k]: v } }));
  const amount = v => Math.max(0, Math.round(Number(v)) || 0);
  const rows = (plan?.rows || []).map(r => {
    const e = edits[r.staffId] || {};
    const gross = e.gross === undefined ? r.gross : amount(e.gross);
    const otherDeduction = e.otherDeduction === undefined ? Math.min(gross, r.otherDeduction) : amount(e.otherDeduction);
    const advanceDeducted = e.advanceDeducted === undefined ? advanceFor(gross, otherDeduction, r.advanceDue) : amount(e.advanceDeducted);
    const net = gross - otherDeduction - advanceDeducted;
    return {
      ...r, gross, otherDeduction, advanceDeducted, net, on: e.include ?? r.include, shown: { gross, otherDeduction, advanceDeducted, ...e },
      problem: net < 0 ? 'Deductions are more than the salary' : advanceDeducted > r.advanceNow ? `Only ${pkr(r.advanceNow)} of advance is owed` : '',
    };
  });
  const paid = rows.filter(r => r.on);
  const total = payrollTotals(paid);
  const done = plan?.done;
  const label = monthLabel(ym);
  const earlier = missing.filter(m => m < ym);
  const joinedLater = rows.filter(r => r.joinedLater).length;
  const undated = rows.reduce((s, r) => s + r.undated, 0);
  const blocked = !canRun ? 'Only a Super Admin or Manager Finance can process payroll.' : paid.some(r => r.problem) ? 'Correct the amounts marked in red first.' : '';
  const allOn = rows.length > 0 && paid.length === rows.length;

  const save = async () => {
    if (busy || done || blocked || !paid.length) return;
    const typed = plan.maybe ? `\n\nCheck first: this salary may already be saved as ${plan.maybe.month}.`
      : plan.typed.length ? `\n\nCheck first: Cash Flow already has ${pkr(typedSum(plan.typed))} under Salaries for this month.` : '';
    if (!(await ask(`Save payroll for ${label}?\n\n${paid.length} staff\nSalaries ${pkr(total.gross)}, taken off the profit of ${label}\nPaid out ${pkr(total.net)}, taken off cash on ${day(date)}${typed}`,{yes:'Save payroll'}))) return;
    setBusy(true); setError('');
    try {
      const lines = paid.map(({ staffId, gross, otherDeduction, advanceDeducted }) => ({ staffId, gross, otherDeduction, advanceDeducted }));
      const r = await API.processPayroll({ month: label, date, lines });
      onDone(r.data);
      toast(`✅ Payroll saved for ${label}: ${pkr(r.data.net)} paid. Advances and Cash Flow are updated.`);
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  };

  const num = (r, k, title) => (
    <input className="fc" type="number" inputMode="numeric" min="0" step="1" aria-label={`${title}, ${r.name}`} value={r.shown[k]} disabled={!r.on || !!done}
      onChange={e => edit(r.staffId, k, e.target.value)} style={{ width: 104, padding: '7px 8px', textAlign: 'right', opacity: r.on ? 1 : 0.45, borderColor: r.on && r.problem ? '#DC2626' : undefined }} />
  );
  const right = { textAlign: 'right' };

  return (
    <div className="mov"><div className="mod mod-lg" role="dialog" aria-modal="true" aria-label={`Process payroll for ${label}`}>
      <div className="mh"><span className="mt">Process Payroll, {label}</span><button type="button" className="mx" aria-label="Close" onClick={onClose} disabled={busy}>✕</button></div>
      <div className="mb">
        <div className="fg fg2" style={{ marginBottom: 12 }}>
          <div className="fgp"><label className="flab" htmlFor="pr-month">Payroll month</label>
            <select id="pr-month" className="fc" value={ym} disabled={busy} onChange={e => changeMonth(e.target.value)}>
              {months.map(m => <option key={m} value={m}>{monthLabel(m)}{doneMonths.has(m) ? ' (done)' : m === thisMonth ? ' (this month)' : ' (not run)'}</option>)}
            </select></div>
          <div className="fgp"><label className="flab" htmlFor="pr-date">Salary paid on</label>
            <input id="pr-date" className="fc" type="date" value={dateBox} min={monthDays(ym).from} max={today} disabled={!past || !!done || busy} onChange={e => changeDate(e.target.value)} onBlur={() => setDateBox(date)} /></div>
        </div>

        {error && <div role="alert" style={RED}>{error}</div>}
        {!plan && !error && <div style={{ color: 'var(--mu)', fontSize: 13, padding: 20, textAlign: 'center' }}>Loading…</div>}
        {plan && <>
          <div className="ss mb14">
            {[['Staff', String(paid.length)], ['Gross Payroll', pkr(total.gross), 'var(--nv)'], ['Advance Ded.', pkr(total.advances), 'var(--am)'], ['Net Payroll', pkr(total.net), 'var(--gn)']].map(([l, v, c]) => (
              <div key={l} className="sp"><div className="spl">{l}</div><div className="spv" style={{ color: c || 'var(--nv)' }}>{v}</div></div>
            ))}
          </div>
          {done ? <div style={AMBER}>Payroll for {label} was already processed on {day(done.date)} ({pkr(done.net)}). It can run only once for each month.</div>
            : past ? <div style={BLUE}>
              These are today’s staff and salaries. Before you save:
              <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                <li>Untick anyone who did not work in {label}.</li>
                <li>Correct any amount that was different then.</li>
                {undated > 0 && <li><strong>Advance Ded.: type only what was really taken from each salary in {label}.</strong> {pkr(undated)} of advances has no date in the app, so it is not taken by itself.</li>}
                {joinedLater > 0 && <li><strong>{joinedLater} {joinedLater === 1 ? 'person has' : 'people have'} a later joining date in the app and {joinedLater === 1 ? 'is' : 'are'} not ticked.</strong> Tick them if they did work.</li>}
                <li>If someone has left and is not in this list, add that salary in Cash Flow under Salaries, dated in {label}.</li>
              </ul>
            </div>
              : <div style={AMBER}>The full advance is taken from each salary. Type a smaller amount under Advance Ded. to take less this month. A Salaries entry is added to Cash Flow when you save.
                {earlier.length > 0 && <div style={{ marginTop: 6 }}><strong>Run {monthsText(earlier)} first,</strong> if those salaries are missing.</div>}</div>}
          {!done && plan.maybe && <div role="alert" style={RED}>
            <strong>This salary is probably saved already.</strong> {plan.maybe.month} has two payrolls. The first one, {pkr(plan.maybe.gross)} paid on {day(plan.maybe.date)}, looks like the salary for {label}. If it is, do not save this. Open it in Payroll History and change its month to {label}.
          </div>}
          {!done && plan.typed.length > 0 && <div role="alert" style={RED}>
            <strong>Salaries may already be entered.</strong> Cash Flow has this under Salaries for {label}. If it is the same salary, delete it there first (Cash Flow, Expense Register), or it will be counted twice.
            {plan.typed.map(t => <div key={t.id} style={{ marginTop: 3 }}>{day(t.date)}: {pkr(t.amt)}{t.desc ? `, ${t.desc}` : ''}</div>)}
          </div>}

          {!done && <div className="tw">
            <table>
              <thead><tr>
                <th style={{ width: 40 }}><input type="checkbox" aria-label="Tick everyone" title="Tick everyone" checked={allOn} onChange={() => setEdits(p => Object.fromEntries(rows.map(r => [r.staffId, { ...p[r.staffId], include: !allOn }])))} style={{ width: 18, height: 18 }} /></th>
                <th>Name</th><th style={right}>Gross Salary</th><th style={right}>Advance Ded.</th><th style={right}>Other Ded.</th><th style={right}>Net Pay</th><th>Bank</th>
              </tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.staffId} style={{ opacity: r.on ? 1 : 0.62 }}>
                    <td><input type="checkbox" aria-label={`Pay ${r.name}`} checked={r.on} onChange={() => edit(r.staffId, 'include', !r.on)} style={{ width: 18, height: 18 }} /></td>
                    <td><div className="fw7">{r.name}</div><div style={{ fontSize: 11, color: 'var(--mu)' }}><span style={{ fontFamily: 'monospace' }}>{r.staffId}</span>{r.position && ` · ${r.position}`}</div>
                      {r.status !== 'Active' && <div style={{ fontSize: 11, color: '#B45309' }}>{r.status} now</div>}
                      {r.joined && <div style={{ fontSize: 11, color: '#B45309' }}>Joined {day(r.joined)}</div>}
                      {r.on && r.problem && <div style={{ fontSize: 11, color: '#B91C1C', fontWeight: 700 }}>{r.problem}</div>}</td>
                    <td style={right}>{num(r, 'gross', 'Gross salary')}</td>
                    <td style={right}>{num(r, 'advanceDeducted', 'Advance deducted')}{r.advanceOwed > 0 && <div style={{ fontSize: 10.5, color: r.undated ? '#B45309' : 'var(--mu)', marginTop: 2 }}>owed {pkr(r.advanceOwed)}{r.undated ? ', no date' : ''}</div>}</td>
                    <td style={right}>{num(r, 'otherDeduction', 'Other deduction')}</td>
                    <td style={{ ...right, fontWeight: 800, color: r.net < 0 ? '#B91C1C' : 'var(--gn)', whiteSpace: 'nowrap' }}>{r.on ? pkr(r.net) : '—'}</td>
                    <td className="c-mu" style={{ fontSize: 11 }}>{r.bank || 'Cash'}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 26, color: 'var(--mu)' }}>No active staff. Add staff first.</td></tr>}
                {rows.length > 0 && <tr style={{ background: 'var(--nv)', color: '#fff' }}>
                  <td colSpan={2} style={{ padding: '10px 13px', fontWeight: 700, color: '#fff' }}>TOTAL</td>
                  {[[total.gross, '#F59E0B'], [total.advances, '#FCA5A5'], [total.other, '#FCA5A5'], [total.net, '#86EFAC']].map(([v, c], i) => <td key={i} style={{ ...right, fontWeight: 800, color: c, padding: '10px 13px', whiteSpace: 'nowrap' }}>{pkr(v)}</td>)}
                  <td />
                </tr>}
              </tbody>
            </table>
          </div>}
          {!done && blocked && <div style={{ fontSize: 12.5, color: '#B91C1C', fontWeight: 600, marginTop: 10 }}>{blocked}</div>}
        </>}
      </div>
      <div className="mft">
        <button type="button" className="btn b-o b-sm" disabled={!plan || !!done || !paid.length} onClick={() => { printHTML(payrollSheet(paid, total), `Payroll Sheet — ${label}`, 'landscape'); }}>🖨 Print Payroll Sheet</button>
        <button type="button" className="btn b-o b-sm" disabled={!plan || !!done || !paid.length} onClick={() => {
          downloadCSV([['Emp ID', 'Name', 'Position', 'Gross Salary', 'Advance Deduction', 'Other Deduction', 'Net Pay', 'Bank', 'Account'], ...paid.map(e => [e.staffId, e.name, e.position, e.gross, e.advanceDeducted, e.otherDeduction, e.net, e.bank, e.acc])], `PGT_Payroll_${label.replace(/ /g, '_')}.csv`);
          toast('Payroll exported to Excel!');
        }}>⬇ Export Excel</button>
        <button type="button" className="btn b-g" disabled={busy || !plan || !!done || !!blocked || !paid.length} onClick={save}>{done ? 'Already processed' : busy ? 'Saving…' : `✓ Save ${label} payroll`}</button>
      </div>
    </div></div>
  );
}

/** A saved payroll: who was paid what, a reprint, its right month, and a way to take a wrong one back. */
export function PayrollRecord({ run, payroll, canUndo, onClose, onMoved, onUndone, toast, printHTML }) {
  const [lines, setLines] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    API.fetchPayrollLines(run.id).then(r => { if (live) setLines((r.data || []).map(l => ({ ...l, name: l.staffName }))); }).catch(e => { if (live) { setLines([]); setError(e.message); } });
    return () => { live = false; };
  }, [run.id]);
  const total = payrollTotals(lines || []);
  const right = { textAlign: 'right' };
  const own = monthKey(run.month);
  const [ym, setYm] = useState(own);
  const paidMonth = run.date.slice(0, 7);
  const taken = new Set(payroll.filter(r => r.id !== run.id).map(r => monthKey(r.month)));
  const months = [...new Set([own, ...[0, -1, -2, -3].map(n => shiftMonth(paidMonth, n)).filter(m => !taken.has(m))])].filter(Boolean).sort().reverse();
  const looksEarlier = likelyEarlier(payroll.filter(r => monthKey(r.month) === own))?.id === run.id && !taken.has(shiftMonth(own, -1));
  const move = async () => {
    if (busy || ym === own || !(await ask(`Change this payroll from ${run.month} to ${monthLabel(ym)}?\n\nIts salaries of ${pkr(run.gross)} will count in the profit of ${monthLabel(ym)} instead of ${run.month}. The amounts and Cash Flow stay the same.`,{yes:'Change month'}))) return;
    setBusy(true); setError('');
    try {
      const { data } = await API.movePayroll(run.id, ym);
      onMoved(data);
      toast(`Payroll changed from ${data.was} to ${data.month}.`);
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const undo = async () => {
    if (busy || !(await ask(`Undo payroll for ${run.month}?\n\nThis takes the salaries of ${pkr(run.gross)} back out of the profit report and removes the ${pkr(run.net)} entry from Cash Flow.${!run.advances ? '' : lines?.length ? ` Advances of ${pkr(run.advances)} will be owed again.` : ` This old payroll has no staff list, so its ${pkr(run.advances)} of advances cannot be put back by the app.`} You can then run ${run.month} again.`,{yes:'Undo payroll',danger:true}))) return;
    setBusy(true); setError('');
    try {
      const { data } = await API.undoPayroll(run.id);
      onUndone(data);
      toast(data.cashLeft ? `${run.month} payroll removed. Its Cash Flow entry had been edited, so please delete that entry yourself.` : `${run.month} payroll removed. You can run it again.`);
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <div className="mov"><div className="mod mod-lg" role="dialog" aria-modal="true" aria-label={`Payroll of ${run.month}`}>
      <div className="mh"><span className="mt">Payroll, {run.month}</span><button type="button" className="mx" aria-label="Close" onClick={onClose} disabled={busy}>✕</button></div>
      <div className="mb">
        <div style={{ fontSize: 13, color: 'var(--mu)', marginBottom: 10 }}>Paid on {day(run.date)}. Salaries {pkr(run.gross)}, advances recovered {pkr(run.advances)}, paid out {pkr(run.net)}.</div>
        {error && <div role="alert" style={RED}>{error}</div>}
        {canUndo && looksEarlier && <div style={AMBER}>{run.month} has two payrolls. This one was paid on {day(run.date)}, so it is probably the salary for <strong>{monthLabel(shiftMonth(own, -1))}</strong>. If so, change its month here.</div>}
        {canUndo && months.length > 1 && <div style={{ display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          <div className="fgp" style={{ flex: '0 1 260px' }}><label className="flab" htmlFor="pr-for">This salary is for</label>
            <select id="pr-for" className="fc" value={ym} disabled={busy} onChange={e => setYm(e.target.value)}>{months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></div>
          <button type="button" className="btn b-am" disabled={busy || ym === own} onClick={move}>Change month</button>
        </div>}
        {!lines && <div style={{ color: 'var(--mu)', fontSize: 13, padding: 20, textAlign: 'center' }}>Loading…</div>}
        {lines && <div className="tw"><table>
          <thead><tr><th>Name</th><th>Position</th><th style={right}>Gross</th><th style={right}>Advance Ded.</th><th style={right}>Other Ded.</th><th style={right}>Net Pay</th></tr></thead>
          <tbody>
            {lines.map(l => <tr key={l.id}><td><div className="fw7">{l.name}</div><div style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--mu)' }}>{l.staffId}</div></td><td className="c-mu">{l.position}</td>
              <td className="c-nv fw7" style={right}>{pkr(l.gross)}</td><td style={{ ...right, color: 'var(--am)' }}>{l.advanceDeducted ? pkr(l.advanceDeducted) : '—'}</td><td style={{ ...right, color: 'var(--mu)' }}>{l.otherDeduction ? pkr(l.otherDeduction) : '—'}</td><td style={{ ...right, fontWeight: 800, color: 'var(--gn)' }}>{pkr(l.net)}</td></tr>)}
            {!lines.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--mu)' }}>No staff list was saved with this payroll.</td></tr>}
          </tbody>
        </table></div>}
      </div>
      <div className="mft">
        {canUndo && <button type="button" className="btn b-r b-sm" onClick={undo} disabled={busy}>{busy ? 'Removing…' : 'Undo this payroll'}</button>}
        <button type="button" className="btn b-o b-sm" disabled={!lines?.length} onClick={() => printHTML(`<p style="font-size:13px;margin-bottom:12px">Month: <strong>${esc(run.month)}</strong> · Paid on: ${day(run.date)} · Staff: ${lines.length}</p>${payrollSheet(lines, total)}`, `Payroll — ${run.month}`, 'landscape')}>🖨 Print</button>
        <button type="button" className="btn b-o b-sm" onClick={onClose} disabled={busy}>Close</button>
      </div>
    </div></div>
  );
}
