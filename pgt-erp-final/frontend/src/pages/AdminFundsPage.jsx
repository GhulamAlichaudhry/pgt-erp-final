import {useEffect,useMemo,useRef,useState} from 'react';
import * as XLSX from 'xlsx-js-style';
import * as API from '../api.js';
import AdminHistoryPanel from './AdminHistoryPanel.jsx';
import {getHead,fundSummary} from '../lib/adminFunds.js';

const money=n=>'Rs '+Number(n||0).toLocaleString('en-PK');
const TYPES={in:'Cash in',out:'Cash out',request:'Fund request',return:'Return to Accounts',refund:'Expense reversal / refund'};
const color={Approved:'#0B7F63',Pending:'#A36500',Rejected:'#B4232B'};
const empty={custodians:[],custodian:null,funds:[],heads:[],entries:[],today:'',manager:false};
const requestId=()=>globalThis.crypto?.randomUUID?.()||('req-'+Date.now()+'-'+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2));

function Badge({status}){return <span className="af-badge" style={{color:color[status]||'var(--mu)',background:status==='Approved'?'#e8f6ef':status==='Pending'?'#fff2d5':'#f1f4f9'}}>{status}</span>}
function Stat({title,value,caption,tone}){return <div className="kc"><div className="kl">{title}</div><div className="kv" style={{color:tone||'var(--nv)'}}>{money(value)}</div><div className="kd">{caption}</div></div>}
function Table({entries,funds,manager,onReverse}){
  const reversed=new Set(entries.filter(x=>x.type==='refund'&&x.status==='Approved').map(x=>x.reversesId));
  if(!entries.length)return <div className="cp" style={{textAlign:'center',color:'var(--mu)',padding:30}}>No entries for the selected fund and dates.</div>;
  return <div className="tw"><table><thead><tr><th>Date</th><th>Fund</th><th>Head / description</th><th>Reference</th><th>Type</th><th>Status</th><th style={{textAlign:'right'}}>Amount</th>{manager&&<th>Action</th>}</tr></thead><tbody>{entries.map(e=><tr key={e.id}><td>{e.date}</td><td>{funds.find(f=>f.id===e.fundCode)?.name||e.fundCode}</td><td><strong>{e.headCode?getHead(e.headCode)?.name:e.description}</strong><div className="af-sub">{e.headCode?e.headCode+' · '+e.description:e.party}</div><div className="af-sub">{e.party} · {e.method}{e.evidence?' · '+e.evidence:''}</div>{e.reviewNote&&<div className="af-sub">Review: {e.reviewNote}</div>}</td><td>{e.reference}</td><td>{TYPES[e.type]}</td><td><Badge status={e.status}/></td><td style={{textAlign:'right',fontWeight:700,color:e.type==='in'?'#0B7F63':e.type==='out'?'#B4232B':'var(--tx)'}}>{money(e.amount)}</td>{manager&&<td>{e.type==='out'&&e.status==='Approved'&&!reversed.has(e.id)&&<button className="btn b-o b-xs" onClick={()=>onReverse(e)}>Reverse</button>}{reversed.has(e.id)&&<span className="af-sub">Reversed</span>}</td>}</tr>)}</tbody></table></div>
}
const CSS=`
.af .af-intro{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap}
.af .af-intro h2{font:700 19px 'Sora',sans-serif;color:var(--nv);margin:0 0 5px}
.af .af-sub{font-size:12px;color:var(--mu);margin-top:3px}
.af .af-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.af .af-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;padding:16px}
.af .af-fund{border:1px solid var(--bd);border-radius:13px;padding:16px;display:flex;flex-direction:column;gap:7px;min-width:0}
.af .af-fund h3{font-size:14px;color:var(--nv);margin:4px 0 0}
.af .af-fund p{font-size:12px;color:var(--mu);margin:0 0 9px;min-height:26px}
.af .af-badge{display:inline-block;border-radius:12px;padding:4px 8px;font-size:11px;font-weight:700;white-space:nowrap}
.af .af-code{background:var(--lt);color:var(--mu);font:600 11px monospace;border-radius:4px;padding:4px 5px;white-space:nowrap}
.af .af-balance{font:700 20px 'Sora',sans-serif;color:#0B7F63}
.af .af-progress{height:6px;border-radius:9px;background:var(--bd);margin:5px 0}
.af .af-progress>span{display:block;height:100%;background:#0B7F63;border-radius:9px}
.af .af-pair{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--mu);flex-wrap:wrap}
.af .af-note{background:#fff5dd;color:#805000;padding:10px;border-radius:8px;font-size:12px}
.af .af-fund .af-actions{margin-top:auto;padding-top:7px}
.af .af-fund .btn{flex:1;justify-content:center}
.af .af-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 16px}
.af .af-reportgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.af .af-reportgrid>div{background:var(--lt);border-radius:9px;padding:14px}
.af .af-reportgrid strong{font-size:17px;color:var(--nv);display:block;margin-top:4px}
.af .af-form{display:grid;grid-template-columns:1fr 1fr;gap:13px;padding:18px}
.af .af-form label,.af .af-filters label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600;color:var(--mu)}
.af .af-form .wide{grid-column:1/-1}
.af .af-filters{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px}
.af .af-filters label{flex:1;min-width:130px}
.af .af-filters label:first-child{flex:2;min-width:220px}
.af .af-modal{position:fixed;inset:0;background:#0d1a3377;display:flex;align-items:center;justify-content:center;z-index:500;overflow:auto;padding:12px}
.af .af-modal>.card{width:min(630px,97vw);max-height:90vh;overflow:auto;box-shadow:0 20px 50px #0003}
.af .af-error{padding:10px 15px;color:#B4232B;background:#fff2f2;border-radius:8px;margin:0 16px;font-size:13px}
.af .af-grid>.card{min-width:0}
@media(max-width:1120px){.af .af-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.af .af-reportgrid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:650px){.af .af-grid{grid-template-columns:1fr;padding:10px}.af .af-form{grid-template-columns:1fr}.af .af-form .wide{grid-column:auto}.af .af-fund p{min-height:0}.af .af-reportgrid strong{font-size:14px}}
@media print{body:has(.af-print) .sb,body:has(.af-print) .topbar,body:has(.af-print) .pbar,body:has(.af-print) .af-no-print{display:none!important}body:has(.af-print) .mn{margin:0!important}body:has(.af-print) .page{padding:0!important}.af-print .card{break-inside:avoid}.af-print .card:has(table){break-inside:auto}.af-print tr{break-inside:avoid}.af-print .tw{overflow:visible}}
`;

export default function AdminFundsPage({user,toast,onExpenseChange}){
  const [data,setData]=useState(empty),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [tab,setTab]=useState('overview'),[fund,setFund]=useState('all'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[modal,setModal]=useState(null),[f,setForm]=useState({}),[formError,setFormError]=useState('');
  const generation=useRef(0);
  const refresh=async(id,initial=false)=>{const n=++generation.current;setError('');if(initial)setLoading(true);try{const r=await API.fetchAdminFunds(id);if(n!==generation.current)return;setData(r.data);if(initial){setFrom(r.data.today.slice(0,7)+'-01');setTo(r.data.today);setFund('all');}}catch(e){if(n===generation.current)setError(e.message)}finally{if(n===generation.current)setLoading(false)}};
  useEffect(()=>{refresh(undefined,true);return()=>{generation.current++}},[user?.id]);
  const {custodian,custodians,manager,funds,heads,entries,today,historyPending=0}=data;
  const enabled=custodian?.enabled;
  const activeFunds=funds.filter(x=>!x.closed&&x.heads.length>0);
  const s=useMemo(()=>fundSummary(entries),[entries]);
  const shown=useMemo(()=>entries.filter(e=>(fund==='all'||e.fundCode===fund)&&e.date>=from&&e.date<=to),[entries,fund,from,to]);
  const before=entries.filter(e=>e.date<from),d=fundSummary(shown),opening=fundSummary(before,fund).balance,closing=opening+d.balance;
  const reportPairs=[['Opening balance',opening],['Confirmed cash in',d.income],['Cash out',d.out],['Funds returned',d.returned],['Expense refunds',d.refund],['Closing balance',closing],['Pending receipts',d.pendingIn],['Pending expenses',d.pendingOut],['Pending returns',d.pendingReturn]];
  const totals=heads.flatMap(h=>h.sub.map(sh=>({code:sh.code,name:sh.name,parent:h.parent,amount:shown.filter(e=>e.headCode===sh.code&&e.status==='Approved'&&['out','refund'].includes(e.type)).reduce((n,e)=>n+(e.type==='refund'?-e.amount:e.amount),0),gross:shown.filter(e=>e.headCode===sh.code&&e.status==='Approved'&&e.type==='out').reduce((n,e)=>n+e.amount,0)}))).filter(h=>h.gross||h.amount);
  const viewStatement=id=>{setFund(id);setTab('reports');window.scrollTo({top:0})};
  const open=(type,id)=>{setFormError('');const fid=activeFunds.find(x=>x.id===id)?.id||activeFunds.find(x=>x.id===fund)?.id||activeFunds[0]?.id;const group=activeFunds.find(x=>x.id===fid)?.heads[0];setForm({fundCode:fid||'',date:today,headCode:heads.find(h=>h.code===group)?.sub[0]?.code||'',amount:'',method:'Cash',party:'',reference:'',description:'',evidence:'',requireApproval:false,requestId:requestId()});setModal({type})};
  const field=(k,v)=>setForm(p=>({...p,[k]:v}));
  const changeFund=v=>{const group=activeFunds.find(x=>x.id===v)?.heads[0];setForm(p=>({...p,fundCode:v,headCode:heads.find(h=>h.code===group)?.sub[0]?.code||''}))};
  const finish=async op=>{setBusy(true);setFormError('');try{await op();setModal(null);await refresh(custodian?.id);if(manager)onExpenseChange?.();toast('Saved successfully. Balances refreshed.')}catch(e){setFormError(e.message)}finally{setBusy(false)}};
  const submit=e=>{e.preventDefault();if(modal.type==='decision')return finish(()=>API.decideAdminFundEntry(modal.entry.id,{decision:modal.decision,note:f.note}));if(modal.type==='reverse')return finish(()=>API.reverseAdminFundExpense(modal.entry.id,{date:f.date,reference:f.reference,description:f.description}));return finish(()=>API.createAdminFundEntry({...f,type:modal.type,custodianId:custodian.id,amount:Number(f.amount)}))};
  const decision=(entry,which)=>{setFormError('');setForm({note:''});setModal({type:'decision',entry,decision:which})};
  const reverse=entry=>{setFormError('');setForm({date:today,reference:'',description:''});setModal({type:'reverse',entry})};
  const download=()=>{const wb=XLSX.utils.book_new();const add=(name,rows)=>XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),name);add('Summary',[['PGT Administrative Fund Statement'],['Custodian',custodian?.name],['Fund',fund==='all'?'All funds':funds.find(f=>f.id===fund)?.name],['From',from,'To',to],...reportPairs]);add('Head totals',[['Code','Expense item','Accounting head','Gross expense','Net expense'],...totals.map(h=>[h.code,h.name,h.parent,h.gross,h.amount])]);add('Transactions',[['Date','Fund','Head code','Type','Status','Reference','Description','Source / payee','Method','Amount PKR','Evidence','Review note','Expense ID'],...shown.map(e=>[e.date,e.fundCode,e.headCode,TYPES[e.type],e.status,e.reference,e.description,e.party,e.method,e.amount,e.evidence,e.reviewNote,e.expenseId])]);XLSX.writeFile(wb,'PGT_Admin_Funds_'+from+'_'+to+'.xlsx');toast('Excel statement downloaded')};
  const btn=(label,fn,cls='b-o',disabled=false)=><button type="button" className={'btn '+cls} disabled={disabled} onClick={fn}>{label}</button>;
  if(loading)return <div className="card cp">Loading administrative funds…</div>;
  return <div className="af"><style>{CSS}</style>
    {error&&<div className="af-error" role="alert">{error} {btn('Retry',()=>refresh(custodian?.id,true),'b-o')}</div>}
    {manager&&<div className="card mb14 af-no-print"><div className="cp af-filters"><label>Administrative custodian<select className="fc" value={custodian?.id||''} onChange={e=>refresh(e.target.value,true)}>{!custodian&&<option value="">No assigned custodian</option>}{custodians.map(u=><option key={u.id} value={u.id}>{u.name} · {u.branch}{u.enabled?'':' · historical'}</option>)}</select></label>{btn('Refresh',()=>refresh(custodian?.id))}</div></div>}
    {!custodian?<div className="card cp">No administrative fund custodian has been assigned. Enable Administrative Funds in Settings → Users & Roles.</div>:<>
      <div className="af-no-print">
        <div className="af-intro"><div><h2>{manager?custodian.name+' — administrative funds':'Your administrative funds'}</h2><div className="af-sub">{custodian.branch} · Track receipts, spending and balances by fund.</div></div><div className="af-actions">{btn(manager?'+ Allocate funds':'+ Cash in',()=>open('in'),'b-g',!enabled||!activeFunds.length)}{btn('+ Cash out',()=>open('out'),'b-p',!enabled||!activeFunds.length)}{btn('Request funds',()=>open('request'),'b-o',!enabled||!activeFunds.length)}{btn('Refresh',()=>refresh(custodian.id))}</div></div>
        <div className="af-tabs">{[['overview','Cash Flow'],['ledger','Transactions'],['reports','Fund reports'],['history','Historical expenses'],['heads','Expense heads'],...(manager?[['approvals','Approvals ('+(entries.filter(e=>e.status==='Pending').length+historyPending)+')']]:[])].map(([id,label])=><button key={id} type="button" onClick={()=>setTab(id)} className={'btn '+(tab===id?'b-p':'b-o')}>{label}</button>)}</div>
      </div>
      {tab==='overview'&&<>
        <div className="kg"><Stat title="Confirmed cash in" value={s.income} caption="All approved receipts" tone="#0B7F63"/><Stat title="Cash out" value={s.out} caption="Posted expenses" tone="#B4232B"/><Stat title="Available balance" value={s.available} caption="After pending outflow reservations" tone="#0B7F63"/><Stat title="Pending cash in" value={s.pendingIn} caption="Not spendable until confirmed" tone="#A36500"/></div>
        <div className="card mb14"><div className="ch"><div><div className="ct">Fund balances</div><div className="af-sub">Independent allocations · internal transfers are not revenue.</div></div>{btn('View fund reports',()=>viewStatement('all'))}</div><div className="af-grid">{funds.map(x=>{const a=fundSummary(entries,x.id);return <article className="af-fund" key={x.id}><div className="af-pair"><span className="af-code">{x.id}</span><Badge status={x.closed?'Closed':a.income?'Funded':'Not funded'}/></div><h3>{x.name}</h3><p>{x.desc}</p><div className="af-balance">{money(a.available)}</div><div className="af-sub">Available balance</div><div className="af-progress"><span style={{width:(a.income?Math.min(100,Math.round((a.out+a.returned-a.refund)*100/a.income)):0)+'%'}}/></div><div className="af-pair"><span>In <b>{money(a.income)}</b></span><span>Out <b>{money(a.out)}</b></span></div>{a.pendingIn>0&&<div className="af-note">{money(a.pendingIn)} awaiting confirmation</div>}{a.pendingOut+a.pendingReturn>0&&<div className="af-note">{money(a.pendingOut+a.pendingReturn)} reserved for pending outflows</div>}<div className="af-actions">{btn('Statement',()=>viewStatement(x.id))}{btn('Add expense',()=>open('out',x.id),'b-p',!enabled||x.closed)}{btn('Return',()=>open('return',x.id),'b-o',!enabled||x.closed||!a.available)}</div></article>})}</div></div>
        <div className="card"><div className="ch"><div className="ct">Recent activity</div>{btn('All transactions',()=>setTab('ledger'))}</div><Table entries={[...entries].reverse().slice(0,8)} funds={funds}/></div>
      </>}
      {['ledger','reports'].includes(tab)&&<>
        <div className="card mb14 af-no-print"><div className="cp af-filters"><label>Fund<select className="fc" value={fund} onChange={e=>setFund(e.target.value)}><option value="all">All funds</option>{funds.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>From<input className="fc" type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label><label>To<input className="fc" type="date" value={to} min={from} max={today} onChange={e=>setTo(e.target.value)}/></label>{tab==='reports'&&<>{btn('Export Excel',download,'b-o',!from||!to||from>to)}{btn('Print / save PDF',()=>window.print(),'b-p',!from||!to||from>to)}</>}</div></div>
        {!from||!to||from>to?<div className="card cp">Choose a valid date range.</div>:<div className={tab==='reports'?'af-print':''}>
          {tab==='reports'&&<><div className="card mb14"><div className="ch"><div><div className="ct">{fund==='all'?'Consolidated administrative statement':funds.find(x=>x.id===fund)?.name}</div><div className="af-sub">{custodian.name} · {from} to {to}</div></div></div><div className="cp"><div className="af-reportgrid">{reportPairs.map(([k,v])=><div key={k}><span className="af-sub">{k}</span><strong>{money(v)}</strong></div>)}</div></div></div><div className="card mb14"><div className="ch"><div className="ct">Expense head totals</div></div><div className="tw"><table><thead><tr><th>Code</th><th>Head</th><th>Cash Flow mapping</th><th>Gross</th><th>Net of refunds</th></tr></thead><tbody>{totals.map(t=><tr key={t.code}><td>{t.code}</td><td><b>{t.name}</b></td><td>{t.parent}</td><td>{money(t.gross)}</td><td>{money(t.amount)}</td></tr>)}</tbody></table></div></div></>}
          <div className="card"><div className="ch"><div className="ct">Detailed statement</div></div><Table entries={shown} funds={funds} manager={manager&&tab==='ledger'} onReverse={reverse}/></div>
        </div>}
      </>}
      {tab==='heads'&&<div className="card"><div className="ch"><div><div className="ct">Unique expense heads</div><div className="af-sub">Doctor fees stay in the Medical Camp, not staff payroll.</div></div></div><div className="tw"><table><thead><tr><th>Code</th><th>Parent head</th><th>Unique expense items</th><th>Cash Flow mapping</th></tr></thead><tbody>{heads.map(h=><tr key={h.code}><td><span className="af-code">{h.code}</span></td><td><b>{h.name}</b></td><td>{h.sub.map(sh=><div key={sh.code} style={{padding:'3px 0'}}><span className="af-code">{sh.code}</span> {sh.name}</div>)}</td><td>{h.parent}</td></tr>)}</tbody></table></div></div>}
      {tab==='history'&&<AdminHistoryPanel key={custodian.id+'-history'} {...{custodian,heads,manager,today,toast,onExpenseChange}}/>}
      {tab==='approvals'&&manager&&<AdminHistoryPanel key={custodian.id+'-review'} {...{custodian,heads,manager,today,toast}} onExpenseChange={()=>{refresh(custodian.id);onExpenseChange?.()}} mode="review"/>}
      {tab==='approvals'&&manager&&<div className="card"><div className="ch"><div className="ct">Pending confirmations</div></div>{entries.filter(e=>e.status==='Pending').length===0?<div className="cp">No pending confirmations.</div>:entries.filter(e=>e.status==='Pending').map(e=><div key={e.id} className="cp" style={{borderBottom:'1px solid var(--bd)',display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><div><Badge status="Pending"/><h3 style={{margin:'7px 0'}}>{funds.find(x=>x.id===e.fundCode)?.name} · {money(e.amount)}</h3><div>{TYPES[e.type]} · {e.description}</div><div className="af-sub">{e.date} · {e.party} · {e.method} · {e.reference}{e.evidence?' · '+e.evidence:''}</div>{e.type==='request'&&<div className="af-sub">Approval of a request does not add cash; record the actual transfer separately.</div>}</div><div className="af-actions">{btn('Reject',()=>decision(e,'Rejected'),'b-r')}{btn('Confirm',()=>decision(e,'Approved'),'b-g')}</div></div>)}</div>}
      {modal&&<div className="af-modal" role="presentation"><div role="dialog" aria-modal="true" aria-label="Administrative transaction" className="card"><div className="ch"><div><div className="ct">{modal.type==='in'?(manager?'Allocate confirmed funds':'Record funds received'):modal.type==='out'?'Record administrative expense':modal.type==='request'?'Request additional funds':modal.type==='return'?'Return unspent funds':modal.type==='reverse'?'Reverse posted expense':'Review pending entry'}</div><div className="af-sub">{modal.type==='in'?(manager?'Confirm only funds actually transferred.':'Receipt is pending until Accounts confirms.'):modal.type==='out'?'Only confirmed available funds and authorized expense heads.':modal.type==='reverse'?'Creates an audited refund/correction, not a deletion.':'Provide the reference and reason.'}</div></div><button className="btn b-o b-xs" onClick={()=>setModal(null)} disabled={busy}>✕</button></div>
      <form onSubmit={submit}><div className="af-form">
      {modal.type==='decision'?<><div className="wide af-note">{modal.decision} {TYPES[modal.entry.type]} · {money(modal.entry.amount)} · {modal.entry.reference}</div><label className="wide">Confirmation / rejection note *<textarea className="fc" value={f.note} onChange={e=>field('note',e.target.value)} required/></label></>:modal.type==='reverse'?<><div className="wide af-note">Reverse {money(modal.entry.amount)} · {modal.entry.reference} · {modal.entry.description}</div><label>Date *<input type="date" className="fc" min={modal.entry.date} max={today} value={f.date} onChange={e=>field('date',e.target.value)} required/></label><label>Unique correction reference *<input className="fc" value={f.reference} onChange={e=>field('reference',e.target.value)} required/></label><label className="wide">Correction / refund reason *<textarea className="fc" value={f.description} onChange={e=>field('description',e.target.value)} required/></label></>:<>
      <label>Fund *<select className="fc" value={f.fundCode} onChange={e=>changeFund(e.target.value)} required>{activeFunds.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Transaction date *<input type="date" className="fc" value={f.date} max={today} onChange={e=>field('date',e.target.value)} required/></label>
      <div className="wide af-note" style={{background:'#e9f7ef',color:'#0B7F63'}}>Confirmed available <b>{money(fundSummary(entries,f.fundCode).available)}</b> · pending {money(fundSummary(entries,f.fundCode).pendingIn)}</div>
      {modal.type==='out'&&<label className="wide">Unique expense head *<select className="fc" value={f.headCode} onChange={e=>field('headCode',e.target.value)} required>{heads.filter(h=>activeFunds.find(x=>x.id===f.fundCode)?.heads.includes(h.code)).map(h=><optgroup key={h.code} label={h.name}>{h.sub.map(sh=><option key={sh.code} value={sh.code}>{sh.code} · {sh.name}</option>)}</optgroup>)}</select></label>}
      <label>Amount (Rs) *<input className="fc" type="number" min="1" step="1" max="100000000" value={f.amount} onChange={e=>field('amount',e.target.value)} required/></label>
      <label>Payment method<select className="fc" value={f.method} onChange={e=>field('method',e.target.value)}>{['Cash','Bank transfer','Cheque','Online Transfer','RTGS'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label>{modal.type==='in'?'Received from':modal.type==='out'?'Payee / recipient':'Account / recipient'} *<input className="fc" maxLength={160} value={f.party} onChange={e=>field('party',e.target.value)} required/></label>
      <label>Voucher / reference *<input className="fc" maxLength={120} value={f.reference} onChange={e=>field('reference',e.target.value)} required/></label>
      <label className="wide">Purpose / description *<textarea className="fc" maxLength={500} value={f.description} onChange={e=>field('description',e.target.value)} required/></label>
      <label className="wide">Evidence / receipt reference (optional)<input className="fc" maxLength={200} placeholder="Invoice/voucher number or location" value={f.evidence} onChange={e=>field('evidence',e.target.value)}/></label>
      {modal.type==='out'&&<label className="wide" style={{flexDirection:'row',alignItems:'center'}}><input type="checkbox" checked={f.requireApproval} onChange={e=>field('requireApproval',e.target.checked)}/> Request Accounts approval for exceptional expense</label>}
      </>}
      </div>{formError&&<div className="af-error" role="alert">{formError}</div>}<div className="ch" style={{justifyContent:'flex-end',borderTop:'1px solid var(--bd)'}}>{btn('Cancel',()=>setModal(null),'b-o',busy)}<button type="submit" className="btn b-p" disabled={busy}>{busy?'Saving…':modal.type==='in'&&!manager?'Submit for confirmation':modal.type==='out'?'Save expense':modal.type==='decision'?'Confirm decision':modal.type==='reverse'?'Post reversal':'Submit'}</button></div></form>
      </div></div>}
    </>}
  </div>
}
