import {useEffect,useMemo,useRef,useState} from 'react';
import * as XLSX from 'xlsx-js-style';
import * as API from '../api.js';

const money=n=>'Rs '+Number(n||0).toLocaleString('en-PK');
const sums=rows=>rows.reduce((s,r)=>({in:s.in+(r.type==='in'?r.amt:0),out:s.out+(r.type==='out'?r.amt:0)}),{in:0,out:0});
const button=(label,onClick,cls='b-o',disabled=false)=><button type="button" className={'btn '+cls} onClick={onClick} disabled={disabled}>{label}</button>;
const monthLabel=m=>new Date(m+'-15T12:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric'});

export default function AdminHistoryPanel({custodian,heads,manager,today,toast,onExpenseChange,mode='history'}){
  const [data,setData]=useState({rows:[],requests:[]}),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [month,setMonth]=useState('all'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[head,setHead]=useState('all'),[modal,setModal]=useState(null),[form,setForm]=useState({}),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
  const serial=useRef(0);
  const refresh=async()=>{const n=++serial.current;setLoading(true);setError('');try{const r=await API.fetchAdminHistory(custodian.id);if(n===serial.current)setData(r.data)}catch(e){if(n===serial.current){setData({rows:[],requests:[]});setError(e.message)}}finally{if(n===serial.current)setLoading(false)}};
  useEffect(()=>{refresh();return()=>{serial.current++}},[custodian.id]);
  const months=[...new Set(data.rows.map(r=>r.date.slice(0,7)).filter(x=>/^\d{4}-\d{2}$/.test(x)))].sort().reverse();
  const chosen=useMemo(()=>data.rows.filter(r=>(month==='all'||r.date.startsWith(month))&&(!from||r.date>=from)&&(!to||r.date<=to)&&(head==='all'||r.cat===head)),[data.rows,month,from,to,head]);
  const valid=!from||!to||from<=to;
  const total=sums(chosen),headTotals=[...new Set(chosen.map(r=>r.cat))].sort().map(cat=>({cat,...sums(chosen.filter(r=>r.cat===cat))}));
  const last=new Map();for(const r of data.requests)if(!last.has(r.expenseId))last.set(r.expenseId,r);
  const open=r=>{setForm({expenseId:r.id,date:r.date,cat:r.cat,desc:r.desc,amt:r.amt,reason:''});setFormError('');setModal({type:'correct',row:r})};
  const decide=(r,decision)=>{setForm({note:''});setFormError('');setModal({type:'decision',row:r,decision})};
  const submit=async e=>{e.preventDefault();setBusy(true);setFormError('');try{if(modal.type==='correct')await API.requestAdminHistoryCorrection({...form,amt:Number(form.amt)});else await API.decideAdminHistoryCorrection(modal.row.id,{decision:modal.decision,note:form.note});setModal(null);await refresh();if(manager)onExpenseChange?.();toast(modal.type==='correct'?'Correction sent to Accounts':'Correction decision saved')}catch(e){setFormError(e.message)}finally{setBusy(false)}};
  const exportFile=()=>{const wb=XLSX.utils.book_new(),add=(name,rows)=>XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),name);
    add('Summary',[['PGT Historical Administrative Expenses'],['Custodian',custodian.name],['Office',custodian.branch],['Month',month==='all'?'All months':month],['From',from||'All'],['To',to||'All'],['Head',head],['Entries',chosen.length],['Cash in',total.in],['Cash out',total.out],['Net historical movement',total.in-total.out],['Note','Original register only; not a current fund balance.']]);
    add('Expense heads',[['Head','Cash in','Cash out','Net cash out'],...headTotals.map(h=>[h.cat,h.in,h.out,h.out-h.in])]);
    add('Transactions',[['Record ID','Date','Head','Description','Office','Paid from','Cash in','Cash out'],...chosen.map(r=>[r.id,r.date,r.cat,r.desc,r.office,r.bank||'',r.type==='in'?r.amt:0,r.type==='out'?r.amt:0])]);
    XLSX.writeFile(wb,'PGT_Historical_Expenses_'+(month==='all'?'All':month)+'.xlsx');toast('Historical expense report downloaded');
  };
  const pending=data.requests.filter(r=>r.status==='Pending');
  const field=(key,value)=>setForm(p=>({...p,[key]:value}));
  if(loading)return <div className="card cp">Loading historical expense register…</div>;
  if(error)return <div className="card cp" role="alert">{error} {button('Retry',refresh)}</div>;
  const requests=mode==='review'?pending:data.requests;
  return <>
    {mode==='history'&&<>
      <div className="card mb14 af-no-print"><div className="ch"><div><div className="ct">Historical expenses &amp; reports</div><div className="af-sub">Existing Cash Flow register · authorized heads, {custodian.branch} office only · no duplicate fund debits.</div></div>{button('Refresh',refresh)}</div><div className="cp af-filters">
        <label>Month<select className="fc" value={month} onChange={e=>{setMonth(e.target.value);setFrom('');setTo('')}}><option value="all">All months</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
        <label>From<input className="fc" type="date" value={from} max={to||today} onChange={e=>{setMonth('all');setFrom(e.target.value)}}/></label>
        <label>To<input className="fc" type="date" value={to} min={from} max={today} onChange={e=>{setMonth('all');setTo(e.target.value)}}/></label>
        <label>Expense head<select className="fc" value={head} onChange={e=>setHead(e.target.value)}><option value="all">All assigned heads</option>{heads.map(h=><option value={h.parent} key={h.parent}>{h.parent}</option>)}</select></label>
        {button('Export Excel',exportFile,'b-o',!valid)}{button('Print / save PDF',()=>window.print(),'b-p',!valid)}
      </div></div>
      {valid?<div className="af-print">
        <div className="card mb14"><div className="ch"><div><div className="ct">Historical administrative register</div><div className="af-sub">{custodian.name} · {custodian.branch} · {month==='all'?'All months':monthLabel(month)} {from||to?' · '+(from||'Start')+' to '+(to||'Today'):''} · {head==='all'?'All assigned heads':head}</div></div></div><div className="cp"><div className="af-reportgrid"><div>Records<strong>{chosen.length}</strong></div><div>Recorded cash in<strong>{money(total.in)}</strong></div><div>Recorded cash out<strong>{money(total.out)}</strong></div><div>Net historical outflow<strong>{money(total.out-total.in)}</strong></div></div><p className="af-sub">These are historical accounting movements, not the current administrative fund balance. Corrections change the original record only after Accounts approves.</p></div></div>
        <div className="card mb14"><div className="ch"><div className="ct">Head totals</div></div><div className="tw"><table><thead><tr><th>Head</th><th>In</th><th>Out</th><th>Net out</th></tr></thead><tbody>{headTotals.map(h=><tr key={h.cat}><td>{h.cat}</td><td>{money(h.in)}</td><td>{money(h.out)}</td><td>{money(h.out-h.in)}</td></tr>)}</tbody></table></div></div>
        <div className="card mb14"><div className="ch"><div className="ct">Original expense entries</div></div>{!chosen.length?<div className="cp">No historical entries in this selection.</div>:<div className="tw"><table><thead><tr><th>Date / ID</th><th>Head</th><th>Description</th><th>Paid from</th><th>In</th><th>Out</th>{!manager&&<th className="af-no-print">Correction</th>}</tr></thead><tbody>{chosen.map(r=><tr key={r.id}><td>{r.date}<div className="af-sub">#{r.id}</div></td><td>{r.cat}</td><td>{r.desc}</td><td>{r.bank||'—'}</td><td>{r.type==='in'?money(r.amt):'—'}</td><td>{r.type==='out'?money(r.amt):'—'}</td>{!manager&&<td className="af-no-print">{last.get(r.id)?.status==='Pending'?<span className="af-sub">Pending review</span>:r.canCorrect?button('Edit / request correction',()=>open(r),'b-o b-xs'):<span className="af-sub">Read only</span>}</td>}</tr>)}</tbody></table></div>}</div>
      </div>:<div className="card cp">Choose a valid date range.</div>}
    </>}
    <div className="card mb14 af-no-print"><div className="ch"><div><div className="ct">{mode==='review'?'Historical corrections — pending approval ('+pending.length+')':'Correction history'}</div><div className="af-sub">Original and proposed values are preserved in the audit trail.</div></div>{button('Refresh',refresh)}</div>{!requests.length?<div className="cp">No {mode==='review'?'pending ':''}historical corrections.</div>:requests.map(r=><div className="cp" style={{borderBottom:'1px solid var(--bd)'}} key={r.id}><strong>#{r.expenseId} · {r.status}</strong><div className="af-sub">Before: {r.before.date} · {r.before.cat} · {money(r.before.amt)} · {r.before.desc}</div><div className="af-sub">Proposed: {r.changes.date} · {r.changes.cat} · {money(r.changes.amt)} · {r.changes.desc}</div><div>Reason: {r.reason}</div>{r.note&&<div>Review: {r.note}</div>}{manager&&r.status==='Pending'&&<div className="af-actions">{button('Reject',()=>decide(r,'Rejected'),'b-r')}{button('Approve correction',()=>decide(r,'Approved'),'b-g')}</div>}</div>)}</div>
    {modal&&<div className="af-modal af-no-print"><div role="dialog" aria-modal="true" aria-label="Historical correction" className="card"><div className="ch"><div className="ct">{modal.type==='correct'?'Request correction to expense #'+modal.row.id:modal.decision+' correction'}</div>{button('Close',()=>setModal(null),'b-o',busy)}</div><form className="af-form" onSubmit={submit}>{modal.type==='correct'?<>
        <label>Date<input className="fc" type="date" value={form.date} max={today} required onChange={e=>field('date',e.target.value)}/></label>
        <label>Expense head<select className="fc" value={form.cat} required onChange={e=>field('cat',e.target.value)}>{heads.map(h=><option key={h.parent}>{h.parent}</option>)}</select></label>
        <label>Amount (Rs)<input className="fc" type="number" min="1" max="100000000" step="1" value={form.amt} required onChange={e=>field('amt',e.target.value)}/></label>
        <label>Direction<input className="fc" readOnly value={modal.row.type==='in'?'Cash in':'Cash out'}/></label>
        <label className="wide">Description<textarea className="fc" value={form.desc} required maxLength={500} onChange={e=>field('desc',e.target.value)}/></label>
        <label className="wide">Reason for correction<textarea className="fc" value={form.reason} required maxLength={500} onChange={e=>field('reason',e.target.value)}/></label>
      </>:<label className="wide">Review note<textarea className="fc" value={form.note} required maxLength={500} onChange={e=>field('note',e.target.value)}/></label>}
      {formError&&<div className="wide af-error" role="alert">{formError}</div>}<div className="wide af-actions"><button className="btn b-p" type="submit" disabled={busy}>{busy?'Saving…':modal.type==='correct'?'Send for approval':modal.decision+' correction'}</button></div></form></div></div>}
  </>;
}
