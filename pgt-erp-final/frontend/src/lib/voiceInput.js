// Pure speech-event handling; can be tested without a microphone.
export function transcriptFromResults(results) {
  const parts = Array.from(results || [], result => {
    const first = result?.[0] || {};
    return {text:String(first.transcript||'').trim(),final:result?.isFinal===true,confidence:Number(first.confidence)};
  }).filter(p=>p.text);
  const all=parts.map(p=>p.text).join(' ').trim();
  const final=parts.filter(p=>p.final).map(p=>p.text).join(' ').trim();
  const known=parts.map(p=>p.confidence).filter(c=>Number.isFinite(c)&&c>0&&c<=1);
  const confidence=known.length===parts.length&&known.length?Math.min(...known):null;
  return {text:all,final,complete:parts.length>0&&parts.every(p=>p.final),confidence};
}
export function voiceDecision(transcript,{auto=true,error=''}={}){
  if(!transcript?.text)return {action:'empty',text:''};
  // Never execute an interim result, partial phrase, or unreliable transcription automatically.
  const confident=transcript.complete&&transcript.text.length<=500&&transcript.confidence!==null&&transcript.confidence>=0.75;
  return {action:auto&&!error&&confident?'ask':'review',text:transcript.text.slice(0,500)};
}
export function localeFor(lang){return lang==='ur'?'ur-PK':'en-IN';}
