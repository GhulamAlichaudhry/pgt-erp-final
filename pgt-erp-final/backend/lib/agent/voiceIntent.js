// Deterministic interpretation of common spoken ERP questions.
// No external service, writes, or generated financial figures.
import { normalize, parseIntent, parsePeriod, presetRange, isRomanUrdu, isUrduScript } from './intent.js';
import { cleanDate, addDays } from './dates.js';
import { INSTALLMENT_HEAD } from '../../../frontend/src/lib/installments.js';

const own = (q, words) => new RegExp('(?:^| )(' + words + ')(?= |$)').test(q);
const months = [
  'january|jan|جنوری','february|feb|فروری','march|mar|مارچ','april|apr|اپریل','may|مئی','june|jun|جون',
  'july|jul|جولائی','august|aug|اگست','september|sept|sep|ستمبر','october|oct|اکتوبر','november|nov|نومبر','december|dec|دسمبر'
];
const ordinal = {first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10,eleventh:11,twelfth:12,fifteenth:15,twentieth:20,thirtieth:30};
const dayNumber = t => ordinal[t] || Number(t.replace(/(st|nd|rd|th)$/,''));
const monthPattern = months.join('|');
const dayPattern = '\\d{1,2}(?:st|nd|rd|th)?|' + Object.keys(ordinal).join('|');
const dayBefore = new RegExp('(?:^| )('+dayPattern+') (?:of )?('+monthPattern+')(?: (20\\d{2}))?(?= |$)','g');
const monthBefore = new RegExp('(?:^| )('+monthPattern+') ('+dayPattern+')(?: (20\\d{2}))?(?= |$)','g');
function spokenDate(q,today) {
  const iso = [...q.matchAll(/(?:^| )(20\d{2}-\d{2}-\d{2})(?= |$)/g)].map(m => cleanDate(m[1]));
  if (iso.length) return iso.some(x => !x) ? { invalid:true } : { preset:'custom',from:iso[0],to:iso[iso.length-1] };
  const compact=q.match(new RegExp('(?:from|between|از) ('+dayPattern+') (?:to|and|تک) ('+dayPattern+') ('+monthPattern+')(?: (20\\d{2}))?(?= |$)'));
  if(compact){
    const mon=String(months.findIndex(v=>v.split('|').includes(compact[3]))+1).padStart(2,'0');
    const d1=String(dayNumber(compact[1])).padStart(2,'0'),d2=String(dayNumber(compact[2])).padStart(2,'0');
    const y=compact[4]||String(Number(today.slice(0,4))-(mon>today.slice(5,7)?1:0));
    const from=cleanDate(y+'-'+mon+'-'+d1),to=cleanDate(y+'-'+mon+'-'+d2);
    return from&&to&&from<=to?{preset:'custom',from,to}:{invalid:true};
  }
  const found=[];
  for (const [rx, reversed] of [[dayBefore,false],[monthBefore,true]]) {
    for (const m of q.matchAll(rx)) {
      const d=dayNumber(m[reversed?2:1]), name=m[reversed?1:2], month=months.findIndex(v=>v.split('|').includes(name))+1;
      const year=m[3]?Number(m[3]):Number(today.slice(0,4));
      const md=String(month).padStart(2,'0')+'-'+String(d).padStart(2,'0');
      const y=m[3]?year:(md>today.slice(5)?year-1:year);
      found.push({index:m.index,date:cleanDate(y+'-'+md),explicitYear:!!m[3],md});
    }
  }
  if (!found.length) return null;
  found.sort((a,b)=>a.index-b.index);
  if(found.length>2 || found.some(x=>!x.date)) return {invalid:true};
  // An explicit year on the end applies to the beginning too, e.g. 1 December to 15 December 2026.
  if(found.length===2 && !found[0].explicitYear && found[1].explicitYear) {
    const y=Number(found[1].date.slice(0,4))-(found[0].md>found[1].md?1:0);
    found[0].date=cleanDate(y+'-'+found[0].md);
  }
  const from=found[0].date,to=found.at(-1).date;
  return !from || !to || from>to ? {invalid:true} : {preset:'custom',from,to};
}

const FOLLOWUP = /^(and |what about |how about |same for |also |aur |or |اب |اور |پھر )/;
const mutation = /^(?:please )?(?:add|create|delete|remove|update|edit|change|mark|post|submit|record|pay|transfer|send)\b/;
const asset = 'asset|assets|owned vehicles|company vehicles|owned trucks|company trucks|property|furniture|equipment|asasa|asasay|اثاثہ|اثاثے|اثاثوں|ایسٹس|پراپرٹی';
const assetPay = 'asset payments?|asset purchase payments?|asset purchases?|vehicle installments?|vehicle instalments?|installments?|instalments?|loan payments?|asset ki qist|qist|qistein|قسط|قسطیں|قسطوں|گاڑی کی قسط';
const receiv = 'accounts receivable|receivables?|owe us|owes us|owed to us|are we owed|customers owe|client dues|debtors?|lena|lene|baqaya|بقایا|لینے|وصول کرنے';
const payab = 'accounts payable|payables?|we owe|owe vendors|owe suppliers|owe brokers|vendor dues|vendor outstanding|creditors?|dena|dene|دینے|واجب الادا';
const current = 'now|right now|currently|at present|abhi|is waqt|ابھی|اس وقت';
const directCount = 'how many|number of|count|kitne|kitni|کتنے|کتنی|تعداد';
const ranks = 'top|most|highest|largest|biggest|maximum|sab se zyada|سب سے زیادہ';
const numberRank = {one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,teen:3,panch:5,paanch:5,تین:3,پانچ:5};

function interpret(question, {today,fallback}) {
  const q=normalize(question);
  const base=parseIntent(question,{today,fallback});
  const spoken=spokenDate(q,today);
  const explicit=spoken || parsePeriod(question,today);
  const i={...base, ...(spoken && !spoken.invalid ? spoken:{}), explicitPeriod:!!explicit, focus:null, ranking:null, tripStatus:null, clarification:null, currentStatus:false};
  if(spoken?.invalid || (i.from && i.to && i.from>i.to)) {i.clarification='date'; return i;}
  if(mutation.test(q) && !own(q,'how much|how many|what|which|who|show|list')) {i.clarification='readOnly';return i;}
  if(own(q,'day before yesterday|parson|پرسوں')) Object.assign(i,{preset:'custom',from:addDays(today,-2),to:addDays(today,-2),explicitPeriod:true});
  if(own(q,'all-time|since start|since inception|from beginning|overall|all time|ever')) Object.assign(i,presetRange('all',today),{explicitPeriod:true});
  // Strong phrases beat single words such as cost, paid, or vehicle.
  const isAsset=own(q,asset) || (own(q,'vehicles|trucks|cars|گاڑیاں') && own(q,'own|owns|owned|our own|company owned|ملکیت')), isAssetPay=own(q,assetPay) || (isAsset && own(q,'spend|spent|paid|pay|purchased|bought|kharcha|خرچ|ادا'));
  const hasProfit=own(q,'profit|net profit|munafa|منافع|پروفٹ|نفع');
  const other=own(q,'excluding|exclude|without|apart from|other than|separate|ke baghair|بغیر|علاوہ');
  if(hasProfit && own(q,'before|excluding|without|pehle|پہلے|بغیر') && (isAsset||isAssetPay)) Object.assign(i,{topic:'profit',focus:'beforeAssets',complex:false});
  else if(hasProfit && own(q,'trip profit|transport profit|ٹرپس کا منافع')) Object.assign(i,{topic:'profit',focus:'tripProfit'});
  else if(hasProfit && !own(q,'compare|versus|vs|why|kyun|کیوں')) Object.assign(i,{topic:'profit',focus:own(q,'expected|forecast|متوقع')?'expected':'companyProfit'});
  else if(isAssetPay && other && !hasProfit) Object.assign(i,{topic:'expenses',heads:null,office:false,focus:'otherCash',complex:false});
  else if(isAssetPay && !hasProfit) Object.assign(i,{topic:'expenses',heads:[INSTALLMENT_HEAD],office:false,focus:'headTotal',complex:false});
  else if(isAsset && !hasProfit) {
    const focus=own(q,'repair|under repair|maintenance|مرمت')?'underRepair':own(q,'in store|stored|اسٹور')?'inStore':own(q,'worth|value|cost|purchase price|kitne ke|qeemat|قیمت|مالیت')?'assetCost':own(q,directCount)?'assetItems':null;
    const vehicle=own(q,'vehicles|trucks|cars|گاڑیاں|ٹرک') && own(q,'own|owns|owned|company|ملکیت');
    const scoped=vehicle ? (focus==='assetCost'?'ownedVehicleCost':focus==='underRepair'?null:'ownedVehicleItems') : focus;
    Object.assign(i,{topic:'assets',heads:null,office:false,focus:scoped});
  } else if(own(q,payab) || own(q,'vendor|vendors|broker|brokers|supplier|suppliers') && own(q,'outstanding|balance|owed|due|dues')) Object.assign(i,{topic:'payables',focus:'payable'});
  else if(own(q,receiv) || own(q,'client|clients|customer|customers') && own(q,'outstanding|balance|due|dues|owed')) Object.assign(i,{topic:'receivables',focus:'receivable'});
  else if(own(q,'cash in hand|cash balance|bank balance|available cash|cash position|nakad|نقدی|کیش')) Object.assign(i,{topic:'cash',focus:'cash'});
  else if(own(q,'money received|money came in|cash received|receipts|collections|collected|received|wasool|وصولی|موصول')) Object.assign(i,{topic:'received',focus:'received'});
  else if(own(q,'revenue|turnover|total sales|income|آمدنی|ریونیو|سیل')) Object.assign(i,{topic:'trips',focus:'revenue'});
  else if(i.topic==='trips' || own(q,'vehicles|trucks|trips|loads|گاڑیاں|ٹرپس|ٹرک')) {
    const status=own(q,'in transit|on the road|on road|en route|intransit|rastay mein|raste mein|راستے میں')?'In Transit':own(q,'booked|booking|بک شدہ')?'Booked':own(q,'delivered|delivery|ڈیلیور')?'Delivered':own(q,'invoiced|invoice issued|انوائس شدہ')?'Invoiced':own(q,'paid trips|trips paid|paid vehicles|paid invoices|ادا شدہ')?'Paid':null;
    if(status) { Object.assign(i,{topic:'trips',tripStatus:status,focus:null,complex:false});if(!i.explicitPeriod && (status==='In Transit'||own(q,current))) Object.assign(i,presetRange('all',today),{currentStatus:true}); }
    else if(own(q,'completed|finished|complete|مکمل')) Object.assign(i,{topic:'trips',focus:'completed'});
    else if(own(q,directCount)) Object.assign(i,{topic:'trips',focus:'trips'});
  } else if(i.topic==='staff' || (own(q,'monthly salary bill|staff salary bill|salary bill|salary budget|ماہانہ تنخواہیں') && !own(q,'paid|payment|spent|ادا'))) Object.assign(i,{topic:'staff',focus:own(q,'salary|salaries|payroll|تنخواہیں|تنخواہ')?'salaryBill':own(q,directCount)?'people':null});
  else if(i.topic==='expenses') Object.assign(i,{focus:i.heads?'headTotal':i.office?'officePaid':'expenses'});
  else if(i.topic==='paid') Object.assign(i,{focus:own(q,'vendor|vendors|broker|brokers|suppliers')?'vendorPaid':'paidTotal'});
  else if(i.topic==='received') i.focus='received';
  if(['receivables','payables'].includes(i.topic) && own(q,ranks) && !own(q,'overdue|oldest|older|days|age|past due|بقایا دن')) {
    const match=q.match(/(?:^| )(?:top|which) (\d{1,2}|[\p{L}]+)(?= |$)/u);
    i.ranking=Math.min(15,Math.max(1,match?(Number(match[1])||numberRank[match[1]]||5):1));
    i.complex=false;
  }
  // Only recognize a direct single-metric question as simple. Comparisons and qualitative reasoning stay with the model.
  if(i.focus && !own(q,'compare|compared|versus|vs|than|why|kyun|کیوں|which|who|average|if|should|top|highest|lowest|most|oldest|overdue|older|کس|کون|زیادہ|اوسط')) i.complex=false;
  if(own(q,'and|aur|اور') && !isAssetPay && hasProfit && own(q,'revenue|turnover|income|expenses|اخراجات|آمدنی')) Object.assign(i,{topic:'overview',focus:null,complex:false});
  return i;
}

export function resolveVoiceIntent(question,{today,fallback,history=[]}={}){
  const i=interpret(question,{today,fallback});
  const q=normalize(question);
  if(i.clarification) return i;
  const prior=Array.isArray(history)?history.filter(x=>x?.role==='user'&&typeof x.content==='string').slice(-6).reverse():[];
  const prev=prior.map(x=>interpret(x.content.slice(0,2000),{today,fallback})).find(x=>x.topic&&!x.clarification);
  const onlyPeriod=!i.topic && i.explicitPeriod && q.length<90;
  if(prev && (onlyPeriod || FOLLOWUP.test(q))) {
    if(!i.topic && onlyPeriod) return {...prev,from:i.from,to:i.to,preset:i.preset,explicitPeriod:true,currentStatus:false,lang:i.lang||prev.lang,complex:prev.complex,followUp:true};
    if(i.topic && !i.explicitPeriod) return {...i,from:prev.from,to:prev.to,preset:prev.preset};
  }
  return i;
}

export function answerLanguage(question,preferred='en'){
  return isUrduScript(question)?'ur':isRomanUrdu(question)?(preferred==='ur'?'ur':'en'):'en';
}
