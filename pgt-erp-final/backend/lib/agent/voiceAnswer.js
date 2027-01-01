// Produce short, spoken answers directly from verified report cards and rows.
import { EN, UR } from '../../../frontend/src/lib/askLabels.js';
import { periodLabel, sentence } from './quick.js';
import { payrollNote } from '../../../frontend/src/lib/payrollMonth.js';
import { pkr } from './text.js';

export function answerIntent(report,{lang='en',preset,intent={}}={}){
  if(!report?.ok) return sentence(report||{ok:false},{lang,preset});
  const ur=lang==='ur', labels=ur?UR:EN;
  const money=n=>ur?pkr(n).replace('Rs ','')+' روپے':pkr(n);
  const amount=c=>c.kind==='money'?money(c.value):String(c.value);
  const period=intent.currentStatus ? (ur?report.to+' تک':'As of '+report.to) : report.asOf ? (ur?report.asOf+' تک':'As of '+report.asOf) : periodLabel({preset,from:report.from,to:report.to},lang);
  const suffix = report.truncated ? (ur?' انتباہ: ریکارڈ مکمل نہیں ہیں۔ مدت چھوٹی کریں۔':' Warning: the report reached its record limit. Choose a shorter period.'):'';
  const note=report.warning==='missingPayroll'?' '+payrollNote(report.missingPayroll,lang):report.warning==='noPayroll'?(ur?' اس مدت کا پے رول درج نہیں ہے۔':' No payroll is recorded for this period.'):'';
  const start=report.party?report.party+', '+period:period;
  if(intent.tripStatus){
    const table=report.tables.find(t=>t.id==='statuses');
    const row=table?.rows.find(r=>r[0]===intent.tripStatus);
    const count=row?.[1]?.count ?? 0;
    const status=ur?({Booked:'بک شدہ','In Transit':'راستے میں',Delivered:'ڈیلیور',Invoiced:'انوائس شدہ',Paid:'ادا شدہ'}[intent.tripStatus]||intent.tripStatus):intent.tripStatus.toLowerCase();
    return ur?`${period}: ${count} ٹرپس ${status}۔${suffix}`:`${period}: ${count} trips are ${status}.${suffix}`;
  }
  if(intent.ranking){
    const t=report.tables.find(t=>['clients','vendors'].includes(t.id));
    const rows=(t?.rows||[]).slice(0,intent.ranking);
    if(!rows.length)return ur?`${period}: کوئی بقایا نہیں ملا۔${suffix}`:`${period}: no outstanding balances were found.${suffix}`;
    const title=report.topic==='receivables'?(ur?'سب سے زیادہ لینے ہیں':'Largest client balances owed to PGT'):(ur?'سب سے زیادہ دینے ہیں':'Largest vendor balances PGT owes');
    return `${period}: ${title}.\n${rows.map((r,i)=>`${i+1}. ${r[0]}: ${money(r[2])}`).join('\n')}${suffix}`;
  }
  const c=report.cards.find(c=>c.id===intent.focus);
  if(c){
    const details = (intent.focus==='expenses' ? ['otherCash','assetCash'] : intent.focus==='companyProfit' ? ['beforeAssets','loans'] : []).map(id=>report.cards.find(x=>x.id===id)).filter(Boolean).map(x=>`${labels[x.id]||x.id} ${amount(x)}`);
    const label=labels[c.id]||c.id;
    return `${start}: ${label} ${amount(c)}${details.length?(ur?'، ':'. ')+details.join(ur?'، ':', '):''}${ur?'۔':'.'}${note}${suffix}`;
  }
  return sentence(report,{lang,preset})+suffix;
}
