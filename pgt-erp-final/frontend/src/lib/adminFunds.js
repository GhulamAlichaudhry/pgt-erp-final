export const HEADS = [
 ['ADM-01','Guest & Mess','Guest & Mess',['Tea & refreshments','Guest meals','Staff meals / dinner','Kitchen supplies']],
 ['ADM-02','Stationery','Stationery',['Paper & printing','Office stationery']],
 ['ADM-03','Courier','Courier',['Courier & postage','Document delivery']],
 ['ADM-04','Travelling','Travelling',['Local official travel','Outstation official travel']],
 ['ADM-05','Computer','Computer',['IT equipment consumables','Software / IT service','Computer repair']],
 ['ADM-06','Office Rent','Office Rent',['Monthly office rent']],
 ['ADM-07','Cleaning','Cleaning',['Cleaning supplies','Cleaning service']],
 ['ADM-08','Utilities','Utilities',['Electricity','Water','Gas','Internet / telephone']],
 ['ADM-09','Fuel','Fuel',['Office generator fuel','Authorized local office fuel']],
 ['ADM-10','Bank Charges','Bank Charges',['Bank service charges']],
 ['ADM-11','Office Maintenance & Repairs','Office Maintenance & Repairs',['Electrical repair','Plumbing repair','Furniture repair','General office maintenance']],
 ['MED-01','Mehar Yasin Medical Camp','Mehar Yasin Medical Camp',['Doctor fees / honorarium','Medicines','Medical consumables','Equipment rental / service','Camp arrangements','Camp refreshments','Nursing / support honorarium','Travel & transport']],
 ['HOM-01','Home / Utility Bills','Home / Utility Bills',['Electricity','Gas','Water','Other approved household bill']],
 ['CHA-01','Charity / Zakat','Charity / Zakat',['Charity','Zakat']],
 ['OTH-01','Other','Other',['Other approved administrative expense']]
].map(([code,name,parent,sub])=>({code,name,parent,sub:sub.map((name,i)=>({code:code+'-'+String(i+1).padStart(2,'0'),name}))}));
export const FUNDS = [
 {id:'OFF-001',name:'Office operations',desc:'Office running costs',heads:HEADS.slice(0,10).filter(h=>h.code!=='ADM-08').map(h=>h.code)},
 {id:'MED-001',name:'Mehar Yasin Medical Camp',desc:'Camp-specific administrative costs',heads:['MED-01']},
 {id:'UTL-001',name:'Office utilities',desc:'Electricity, water, gas and connectivity',heads:['ADM-08']},
 {id:'REP-001',name:'Office repairs & maintenance',desc:'Non-asset office repairs',heads:['ADM-11']},
 {id:'HOM-001',name:'Home / Utility Bills',desc:'Approved household bills',heads:['HOM-01']},
 {id:'CHA-001',name:'Charity / Zakat',desc:'Approved charity allocations',heads:['CHA-01']},
 {id:'OTH-001',name:'Other administration',desc:'Approved exceptional administrative costs',heads:['OTH-01']}
];

export const REPAIR_HEAD = 'Office Maintenance & Repairs';
export const getFund = id => FUNDS.find(f => f.id === id);
export const getHead = code => HEADS.flatMap(h => h.sub.map(s=>({...s, group:h.name,parent:h.parent, groupCode:h.code}))).find(s=>s.code===code);
export function allowedAdminHeads(limits) {
  const parents = limits?.expenses?.heads || [];
  return HEADS.filter(h => parents.includes(h.parent) || (h.code === 'ADM-11' && limits?.adminFunds === true && limits?.repairs === true));
}
export function adminCatalog(limits) {
  const heads = allowedAdminHeads(limits);
  return {heads, funds: FUNDS.map(f=>({...f,heads:f.heads.filter(code=>heads.some(h=>h.code===code))})).filter(f=>f.heads.length)};
}
export function fundSummary(rows, fund='all', asOf='9999-99-99') {
  const r=rows.filter(x=>(fund==='all'||x.fundCode===fund)&&x.date<=asOf);
  const total=(type,status='Approved')=>r.filter(x=>x.type===type&&x.status===status).reduce((sum,x)=>sum+x.amount,0);
  const income=total('in'),out=total('out'),returned=total('return'),refund=total('refund'),pendingIn=total('in','Pending'),pendingOut=total('out','Pending'),pendingReturn=total('return','Pending'),requested=total('request','Pending');
  const balance=income-out-returned+refund;
  return {income,out,returned,refund,pendingIn,pendingOut,pendingReturn,requested,balance,available:balance-pendingOut-pendingReturn};
}
// All date checkpoints must have enough approved funds (including reserved pending expenses/returns).
export function nonnegativeTimeline(rows) {
  const days = [...new Set(rows.map(r=>r.date))].sort();
  return days.every(day=>fundSummary(rows,'all',day).available >= 0);
}
