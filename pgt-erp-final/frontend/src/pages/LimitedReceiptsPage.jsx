import {useEffect,useRef,useState} from 'react';
import * as API from '../api.js';

// Limited Entry: the only financial values on this page are this user's own
// recorded client receipts. Client balances and every edit/delete action stay closed.
const pkr=n=>'Rs '+Number(n||0).toLocaleString('en-PK');
const today=()=> {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const x=Object.fromEntries(parts.map(p=>[p.type,p.value]));return x.year+'-'+x.month+'-'+x.day;
};
const blank=()=>({clientId:'',date:today(),amount:'',method:'Online Transfer',bank:'',ref:''});
const methods=['Online Transfer','Cash','Cheque','RTGS'];
export default function LimitedReceiptsPage({banks=[],toast}){
  const [form,setForm]=useState(blank);
  const [clients,setClients]=useState([]);
  const [month,setMonth]=useState(()=>today().slice(0,7));
  const [rows,setRows]=useState([]);
  const [truncated,setTruncated]=useState(false);
  const [loading,setLoading]=useState(true);
  const [clientLoading,setClientLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  const [success,setSuccess]=useState('');
  const saving=useRef(false),last=useRef(null);
  const update=(key,value)=>{setForm(f=>({...f,[key]:value}));setSuccess('');};
  useEffect(()=>{
    let alive=true;
    setClientLoading(true);
    API.fetchReceiptClients().then(r=>{if(alive)setClients(r.data||[]);}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setClientLoading(false);});
    return()=>{alive=false;};
  },[revision]);
  useEffect(()=>{
    let alive=true;setLoading(true);setRows([]);setTruncated(false);
    API.fetchOwnReceipts(month).then(r=>{if(alive){setRows(r.data||[]);setTruncated(!!r.truncated);}}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[month,revision]);
  const fail=m=>{setError(m);toast?.(m);};
  const save=async e=>{
    e.preventDefault();
    if(saving.current)return;
    setError('');setSuccess('');
    const client=clients.find(c=>String(c.id)===String(form.clientId));
    if(!client)return fail('Choose an active client.');
    if(!form.date||form.date>today())return fail('Choose a valid receipt date, not in the future.');
    const amount=Number(form.amount);
    if(!/^\d+$/.test(form.amount)||!Number.isSafeInteger(amount)||amount<=0||amount>2000000000)return fail('Enter a positive whole-number amount in rupees.');
    const bank=form.bank.trim()||(form.method==='Cash'?'Cash':'');
    if(!bank||!form.ref.trim())return fail('Enter the receiving account and receipt/transaction reference.');
    const data={clientId:client.id,date:form.date,amount,method:form.method,bank,ref:form.ref.trim()};
    const payload=JSON.stringify(data);
    try{
      if(last.current?.payload!==payload)last.current={payload,key:crypto.randomUUID()};
    }catch{return fail('This browser cannot create a safe receipt reference. Refresh with Chrome.');}
    saving.current=true;setBusy(true);
    try{
      const result=await API.createReceipt({...data,requestId:last.current.key});
      if(!result?.data?.id)throw new Error('Receipt was not confirmed. Retry the same entry to check it safely.');
      setSuccess(`Recorded ${pkr(amount)} received from ${client.name}. Reference: ${data.ref}`);
      toast?.('Receipt recorded successfully');
      setForm(f=>({...blank(),date:f.date,method:f.method,bank:f.bank}));
      setMonth(form.date.slice(0,7));setRevision(r=>r+1);last.current=null;
    }catch(err){if(!err.cancelled)fail(err.message||'Receipt not confirmed. Retry the same entry.');}
    finally{saving.current=false;setBusy(false);}
  };
  const sum=rows.reduce((n,r)=>n+r.amount,0);
  return <div>
    <div className="card mb14">
      <div className="ch"><div className="ct">Record a client receipt</div></div>
      <div className="cp">
        <p style={{color:"var(--mu)",fontSize:13,margin:"0 0 15px"}}>Record money actually received. It updates the client ledger and Cash Flow automatically. No extra Cash Flow entry is needed. Accounts can correct a mistake.</p>
        <form onSubmit={save}>
          <div className="fg fg2 mb14">
            <div className="fgp" style={{gridColumn:'1/-1'}}><label className="flab" htmlFor="lr-client">Client *</label>
              <select className="fc" id="lr-client" value={form.clientId} required disabled={busy||clientLoading} onChange={e=>update('clientId',e.target.value)}>
                <option value="">{clientLoading?'Loading clients…':'Choose client'}</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
              </select></div>
            <div className="fgp"><label className="flab" htmlFor="lr-date">Date received *</label><input className="fc" id="lr-date" type="date" required max={today()} value={form.date} disabled={busy} onChange={e=>update('date',e.target.value)}/></div>
            <div className="fgp"><label className="flab" htmlFor="lr-amount">Amount (Rs) *</label><input className="fc" id="lr-amount" type="number" min="1" max="2000000000" step="1" inputMode="numeric" required value={form.amount} disabled={busy} onChange={e=>update('amount',e.target.value)}/></div>
            <div className="fgp"><label className="flab" htmlFor="lr-method">Payment method *</label><select id="lr-method" className="fc" value={form.method} disabled={busy} onChange={e=>update('method',e.target.value)}>{methods.map(x=><option key={x}>{x}</option>)}</select></div>
            <div className="fgp"><label className="flab" htmlFor="lr-bank">Received into *</label><input id="lr-bank" className="fc" list="lr-bank-list" maxLength={120} placeholder={form.method==='Cash'?'Cash or account':'Select or type account'} value={form.bank} disabled={busy} required={form.method!=='Cash'} onChange={e=>update('bank',e.target.value)}/><datalist id="lr-bank-list"><option value="Cash"/>{banks.filter(b=>b!=='Cash').map(b=><option key={b} value={b}/>)}</datalist></div>
            <div className="fgp" style={{gridColumn:'1/-1'}}><label className="flab" htmlFor="lr-ref">Transaction reference / cash receipt number *</label><input className="fc" id="lr-ref" required maxLength={120} placeholder="Unique transaction or voucher reference" value={form.ref} disabled={busy} onChange={e=>update('ref',e.target.value)}/></div>
          </div>
          {error&&<p role="alert" style={{color:'var(--rd)',margin:'8px 0'}}>{error}</p>}
          {success&&<p role="status" style={{color:'var(--nv)',fontWeight:700,margin:'8px 0'}}>{success}</p>}
          <div style={{display:'flex',justifyContent:'flex-end',gap:8}}><button type="submit" className="btn b-g" disabled={busy||clientLoading||!clients.length}>{busy?'Recording…':'Record receipt'}</button></div>
        </form>
      </div>
    </div>
    <div className="card">
      <div className="ch" style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
        <div className="ct">My recorded receipts</div>
        <div style={{display:'flex',gap:8,alignItems:'center'}}><label htmlFor="lr-month">Month</label><input className="fc" id="lr-month" type="month" max={today().slice(0,7)} value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}} style={{width:'auto'}}/><button className="btn b-o" type="button" disabled={busy||loading} onClick={()=>{setError('');setRevision(r=>r+1)}}>Refresh</button></div>
      </div>
      {loading?<div className="cp">Loading your receipts…</div>:rows.length?<div className="tw"><table><thead><tr><th>Date</th><th>Client</th><th>Method</th><th>Received into</th><th>Reference</th><th style={{textAlign:'right'}}>Amount</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.date}</td><td>{r.client||'Client unavailable'}</td><td>{r.method}</td><td>{r.bank}</td><td>{r.ref}</td><td style={{textAlign:'right',fontWeight:700}}>{pkr(r.amount)}</td></tr>)}</tbody><tfoot><tr><td colSpan={5} style={{fontWeight:700}}>{truncated?'Total shown (first 1,000)':'Total recorded by me'}</td><td style={{textAlign:'right',fontWeight:800}}>{pkr(sum)}</td></tr></tfoot></table></div>:<div className="cp" style={{color:'var(--mu)'}}>No receipts recorded by you for this month.</div>}
      {truncated&&<div className="cp" style={{color:'var(--mu)'}}>Showing the newest 1,000 receipts. Ask Accounts for the full report.</div>}
    </div>
  </div>;
}
