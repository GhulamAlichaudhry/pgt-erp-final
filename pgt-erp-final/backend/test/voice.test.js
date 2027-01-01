import '../server.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveVoiceIntent, answerLanguage } from '../lib/agent/voiceIntent.js';
import { answerIntent } from '../lib/agent/voiceAnswer.js';
import { presetRange } from '../lib/agent/intent.js';
import { transcriptFromResults, voiceDecision, localeFor } from '../../frontend/src/lib/voiceInput.js';
const today='2027-01-02', fallback=presetRange('today',today);
const opts={today,fallback};
const cases=[
  ['How many trucks are on the road right now?','trips',null,'In Transit','2000-01-01','2027-01-02'],
  ['How many trips were delivered yesterday?','trips',null,'Delivered','2027-01-01','2027-01-01'],
  ['How much are our assets worth?','assets','assetCost',null,today,today],
  ['How many vehicles do we own?','assets','ownedVehicleItems',null,today,today],
  ['How much did we spend on assets last month?','expenses','headTotal',null,'2026-12-01','2026-12-31'],
  ['How much did we spend excluding asset payments last month?','expenses','otherCash',null,'2026-12-01','2026-12-31'],
  ['Profit before asset payments in December 2026','profit','beforeAssets',null,'2026-12-01','2026-12-31'],
  ['Trip profit from 1 December to 15 December 2026','profit','tripProfit',null,'2026-12-01','2026-12-15'],
  ['Profit from first to fifteenth December 2026','profit','companyProfit',null,'2026-12-01','2026-12-15'],
  ['Revenue January first 2027','trips','revenue',null,'2027-01-01','2027-01-01'],
  ['Cash in hand','cash','cash',null,today,today],
  ['How much do customers owe us?','receivables','receivable',null,today,today],
  ['How much do we owe vendors?','payables','payable',null,today,today],
  ['How much was paid to vendors yesterday?','paid','vendorPaid',null,'2027-01-01','2027-01-01'],
  ['How much money came in last month?','received','received',null,'2026-12-01','2026-12-31'],
  ['How many employees do we have?','staff','people',null,today,today],
  ['Monthly salary bill','staff','salaryBill',null,'2027-01-01',today],
  ['آج کتنا خرچہ ہوا؟','expenses','expenses',null,today,today],
  ['اس مہینے کتنے ٹرپس ہوئے','trips','trips',null,'2027-01-01',today],
  ['ابھی کتنے ٹرپس راستے میں ہیں؟','trips',null,'In Transit','2000-01-01',today],
  ['is mahine kitna kharcha hua','expenses','expenses',null,'2027-01-01',today],
  ['profit and revenue last month','overview',null,null,'2026-12-01','2026-12-31']
];
for(const [question,topic,focus,status,from,to] of cases)test('Voice intent: '+question,()=>{
  const r=resolveVoiceIntent(question,opts);assert.deepEqual([r.topic,r.focus,r.tripStatus,r.from,r.to],[topic,focus,status,from,to]);
  assert.equal(r.complex,false);
});
test('ranking, clarification and followup',()=>{
  assert.equal(resolveVoiceIntent('Who owes us the most?',opts).ranking,1);
  assert.equal(resolveVoiceIntent('Top five vendor payables',opts).ranking,5);
  assert.equal(resolveVoiceIntent('Which 5 clients owe us the most?',opts).ranking,5);
  assert.equal(resolveVoiceIntent('Delete all trips',opts).clarification,'readOnly');
  assert.equal(resolveVoiceIntent('Profit on 31 February 2026',opts).clarification,'date');
  const history=[{role:'user',content:'Revenue this month'}];
  const r=resolveVoiceIntent('And last month?',{...opts,history});
  assert.deepEqual([r.topic,r.focus,r.from,r.to],['trips','revenue','2026-12-01','2026-12-31']);
  assert.equal(answerLanguage('is mahine kitna kharcha hua','ur'),'ur');
  assert.equal(answerLanguage('How much profit','ur'),'en');
  assert.equal(answerLanguage('آج کا منافع','en'),'ur');
});
test('the answer is grounded, includes the requested metric and flags a capped report',()=>{
  const report={ok:true,topic:'profit',from:'2026-12-01',to:'2026-12-31',cards:[
    {id:'companyProfit',kind:'money',value:100000},{id:'beforeAssets',kind:'money',value:150000},{id:'loans',kind:'money',value:50000}],tables:[],truncated:true};
  const r=answerIntent(report,{lang:'en',preset:'custom',intent:{focus:'companyProfit'}});
  assert.match(r,/December 2026: Company profit Rs 100,000/);
  assert.match(r,/Asset payments \(net\) Rs 50,000/); assert.match(r,/record limit/);
  assert.match(answerIntent(report,{intent:{focus:'beforeAssets'},preset:'custom'}),/Profit before asset payments Rs 150,000/);
  const ranked={ok:true,topic:'receivables',asOf:today,cards:[],tables:[{id:'clients',rows:[['Example A',{count:7},50000],['Example B',{count:3},20000]]}]};
  assert.match(answerIntent(ranked,{intent:{ranking:1}}),/1\. Example A: Rs 50,000/);
  assert.doesNotMatch(answerIntent(ranked,{intent:{ranking:1}}),/Example B/);
  const trips={ok:true,topic:'trips',from:today,to:today,cards:[],tables:[{id:'statuses',rows:[['In Transit',{count:13}]]}]};
  assert.match(answerIntent(trips,{intent:{tripStatus:'In Transit'},preset:'today'}),/13 trips are in transit/);
});
test('speech handling sends only confident final results, never interim or errors',()=>{
  const result=(text,confidence,isFinal)=>Object.assign([{transcript:text,confidence}],{isFinal});
  const final=transcriptFromResults([result('Profit last month',.93,true)]);
  assert.deepEqual(voiceDecision(final),{action:'ask',text:'Profit last month'});
  assert.equal(voiceDecision(final,{auto:false}).action,'review');
  assert.equal(voiceDecision(final,{error:'network'}).action,'review');
  assert.equal(voiceDecision(transcriptFromResults([result('profit',.99,false)])).action,'review');
  assert.equal(voiceDecision(transcriptFromResults([result('profit',.2,true)])).action,'review');
  assert.equal(voiceDecision(transcriptFromResults([result('profit',0,true)])).action,'review');
  assert.equal(voiceDecision(transcriptFromResults([])).action,'empty');
  assert.equal(localeFor('ur'),'ur-PK');assert.equal(localeFor('en'),'en-IN');
});
