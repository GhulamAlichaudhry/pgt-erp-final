// Sign-in screen. Looks only: the parent passes the same state and the same
// doLogin that the app has always used, so how sign-in works is unchanged.
import React, { useState } from 'react';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

const Ico = ({ d, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const I = {
  mail: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></>,
  lock: <><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></>,
  eyeOff: <><path d="M3 3l18 18"/><path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.3 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>,
  trip: <><path d="M3 16.5V7a1.5 1.5 0 0 1 1.5-1.5h9V16.5"/><path d="M13.5 9.5h4l3 3.5v3.5h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></>,
  people: <><circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.8c1.6.6 2.7 2 3 4.7"/></>,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="16.5" cy="14.5" r="1.1"/></>,
  alert: <><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.3" r=".6" fill="currentColor"/></>,
  arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
  shield: <><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6Z"/><path d="m9 12 2.2 2.2L15 10.4"/></>,
};

export const LOGIN_CSS = `
.lg{min-height:100vh;display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,1fr);background:#F4F6FB;font-family:'DM Sans',sans-serif}
.lg-brand{position:relative;overflow:hidden;color:#E8EEF8;padding:44px 56px;display:flex;flex-direction:column;
  background:radial-gradient(70% 60% at 100% 0%,#2C4374 0%,transparent 62%),radial-gradient(60% 50% at 0% 100%,#3A2A0B 0%,transparent 60%),linear-gradient(160deg,#101F3D 0%,#0A1426 100%)}
.lg-brand:before{content:"";position:absolute;inset:0;background-image:radial-gradient(#FFFFFF14 1px,transparent 1px);background-size:22px 22px;mask-image:linear-gradient(180deg,#000 0%,transparent 85%);-webkit-mask-image:linear-gradient(180deg,#000 0%,transparent 85%);pointer-events:none}
.lg-logo{display:flex;align-items:center;gap:12px;position:relative}
.lg-mark{width:46px;height:46px;border-radius:14px;background:linear-gradient(145deg,#FFC24D,#F59E0B);color:#1B1300;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 28px #F59E0B55,inset 0 1px 0 #FFFFFF80}
.lg-co{font-family:'Sora',sans-serif;font-size:17px;font-weight:800;color:#fff;line-height:1.15}
.lg-sub{font-size:12.5px;color:#9FB0CC;margin-top:2px}
.lg-hero{position:relative;margin-top:auto;padding-top:40px}
.lg-kick{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:#FFC24D;background:#FFB0201A;border:1px solid #FFB02040;padding:5px 11px;border-radius:99px}
.lg-kick i{width:7px;height:7px;border-radius:50%;background:#3DE0AC;box-shadow:0 0 0 0 #3DE0AC88;animation:lgPulse 2.2s infinite}
.lg-h1{font-family:'Sora',sans-serif;font-size:38px;line-height:1.12;font-weight:800;letter-spacing:-1px;color:#fff;margin:18px 0 12px;max-width:470px}
.lg-h1 span{background:linear-gradient(90deg,#FFC24D,#FB923C);-webkit-background-clip:text;background-clip:text;color:transparent}
.lg-p{font-size:15px;line-height:1.6;color:#A9B8D2;max-width:430px}
.lg-route{position:relative;margin:30px 0 8px;max-width:470px}
.lg-route svg{width:100%;height:auto;display:block}
.lg-route .road{stroke:#FFFFFF26;stroke-width:2;stroke-dasharray:2 7;stroke-linecap:round}
.lg-route .lit{stroke:url(#lgGrad);stroke-width:3;stroke-linecap:round;stroke-dasharray:520;stroke-dashoffset:520;animation:lgDraw 3.2s ease-out forwards}
.lg-route .dot{animation:lgFade .4s 3s both;transform-origin:456px 26px}
.lg-pins{display:flex;justify-content:space-between;font-size:12px;color:#8FA2C2;max-width:470px}
.lg-pins b{display:block;color:#fff;font-size:13px;font-weight:700}
.lg-feats{position:relative;display:grid;gap:10px;margin-top:30px;max-width:470px}
.lg-feat{display:flex;align-items:center;gap:12px;padding:11px 13px;border-radius:14px;background:#FFFFFF0A;border:1px solid #FFFFFF14;backdrop-filter:blur(6px);animation:lgUp .5s both}
.lg-feat:nth-child(2){animation-delay:.08s}.lg-feat:nth-child(3){animation-delay:.16s}
.lg-fi{width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex:none}
.lg-ft{font-size:14px;font-weight:700;color:#fff}.lg-fs{font-size:12.5px;color:#93A5C4;margin-top:1px}
.lg-foot{position:relative;margin-top:34px;font-size:12px;color:#7F92B3;line-height:1.7}
.lg-side{display:flex;align-items:center;justify-content:center;padding:40px 28px;position:relative}
.lg-card{width:100%;max-width:410px;animation:lgUp .45s both}
.lg-hi{font-size:13px;font-weight:700;color:#C77700;letter-spacing:.3px}
.lg-t{font-family:'Sora',sans-serif;font-size:28px;font-weight:800;color:#1B2A4A;letter-spacing:-.6px;margin:6px 0 6px}
.lg-tsub{font-size:14.5px;color:#64748B;margin-bottom:28px}
.lg-lab{display:block;font-size:13px;font-weight:700;color:#334155;margin-bottom:7px}
.lg-field{position:relative;margin-bottom:16px}
.lg-in{width:100%;height:50px;border:1.5px solid #DCE3EE;border-radius:13px;padding:0 46px 0 44px;font-size:15px;color:#1E293B;background:#fff;outline:none;transition:border-color .18s,box-shadow .18s,background .18s;font-family:inherit}
.lg-in::placeholder{color:#A3B0C3}
.lg-in:hover{border-color:#C5D0E0}
.lg-in:focus{border-color:#F59E0B;box-shadow:0 0 0 4px #F59E0B26}
.lg-ic{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:#94A3B8;display:flex;pointer-events:none;transition:color .18s}
.lg-field:focus-within .lg-ic{color:#C77700}
.lg-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:38px;height:38px;border:none;background:transparent;border-radius:10px;color:#64748B;display:flex;align-items:center;justify-content:center;cursor:pointer}
.lg-eye:hover{background:#F1F5F9;color:#1B2A4A}
.lg-eye:focus-visible{outline:2px solid #F59E0B;outline-offset:1px}
.lg-caps{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#B45309;font-weight:600;margin:-8px 0 14px}
.lg-err{display:flex;gap:9px;align-items:flex-start;background:#FEF2F2;border:1px solid #FECACA;color:#B91C1C;border-radius:12px;padding:11px 13px;font-size:13.5px;font-weight:600;margin-bottom:16px;animation:lgShake .4s}
.lg-btn{width:100%;height:52px;border:none;border-radius:14px;cursor:pointer;font-family:'Sora',sans-serif;font-size:16px;font-weight:700;color:#1B1300;
  background:linear-gradient(135deg,#FFC24D 0%,#F59E0B 100%);box-shadow:0 12px 26px #F59E0B44,inset 0 1px 0 #FFFFFF80;display:flex;align-items:center;justify-content:center;gap:9px;transition:transform .15s,box-shadow .15s,filter .15s;margin-top:6px}
.lg-btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 16px 30px #F59E0B55,inset 0 1px 0 #FFFFFF80}
.lg-btn:active:not(:disabled){transform:translateY(0)}
.lg-btn:disabled{cursor:wait;filter:saturate(.8) brightness(.97)}
.lg-btn:focus-visible{outline:3px solid #1B2A4A;outline-offset:2px}
.lg-spin{width:18px;height:18px;border-radius:50%;border:2.5px solid #1B130033;border-top-color:#1B1300;animation:lgSpin .7s linear infinite}
.lg-safe{display:flex;align-items:center;justify-content:center;gap:7px;font-size:12.5px;color:#64748B;margin-top:18px}
.lg-help{text-align:center;font-size:12.5px;color:#94A3B8;margin-top:26px;padding-top:18px;border-top:1px solid #E6EBF3}
.lg-help b{color:#475569;font-weight:600}
@keyframes lgDraw{to{stroke-dashoffset:0}}
@keyframes lgFade{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
@keyframes lgUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes lgSpin{to{transform:rotate(360deg)}}
@keyframes lgPulse{0%{box-shadow:0 0 0 0 #3DE0AC88}70%{box-shadow:0 0 0 8px #3DE0AC00}100%{box-shadow:0 0 0 0 #3DE0AC00}}
@keyframes lgShake{0%,100%{transform:none}25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
@media (prefers-reduced-motion:reduce){.lg *,.lg *:before{animation:none !important;transition:none !important}.lg-route .lit{stroke-dashoffset:0}.lg-route .tk{offset-distance:100%}}
html[data-theme=dark] .lg{background:#0A1426}
html[data-theme=dark] .lg-t{color:#F1F5F9}
html[data-theme=dark] .lg-tsub,html[data-theme=dark] .lg-safe{color:#94A3B8}
html[data-theme=dark] .lg-lab{color:#CBD5E1}
html[data-theme=dark] .lg-in{background:#0E1A30;border-color:#2A3B5C;color:#E2E8F0;color-scheme:dark}
html[data-theme=dark] .lg-in:hover{border-color:#3A4D72}
html[data-theme=dark] .lg-eye:hover{background:#1A2A48;color:#E2E8F0}
html[data-theme=dark] .lg-help{border-color:#22314F}
html[data-theme=dark] .lg-help b{color:#CBD5E1}
html[data-theme=dark] .lg-err{background:#3B1218;border-color:#7F1D1D;color:#FCA5A5}
html[data-theme=dark] .lg-caps{color:#FBBF24}
@media (max-width:900px){
  .lg{grid-template-columns:1fr;grid-template-rows:auto 1fr;background:#0A1426}
  .lg-brand{padding:26px 22px 64px}
  .lg-hero{margin-top:0;padding-top:26px}
  .lg-h1{font-size:27px;letter-spacing:-.6px;margin:14px 0 8px}
  .lg-p{font-size:14px}
  .lg-route{margin:18px 0 4px}
  .lg-feats,.lg-foot{display:none}
  .lg-side{align-items:flex-start;padding:0;margin-top:-40px}
  .lg-card{max-width:none;background:#F4F6FB;border-radius:24px 24px 0 0;padding:28px 22px 34px;min-height:100%;box-shadow:0 -12px 30px #00000033}
  html[data-theme=dark] .lg-card{background:#0F1B31}
  .lg-t{font-size:24px}
  .lg-tsub{margin-bottom:22px}
  .lg-in{font-size:16px}
}
`;

const FEATS = [
  [I.trip, '#3B82F6', 'Trips from booking to payment', 'Every load, rate and status in one log book'],
  [I.people, '#10B981', 'Clients and vendors', 'Who owes PGT and who PGT owes, always current'],
  [I.wallet, '#F59E0B', 'Cash, payroll and FBR invoices', 'Money in and out, salaries and tax invoices'],
];

export default function LoginView({ co, em, setEm, pw, setPw, err, loading, onSubmit }) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const capsCheck = e => { if (e.getModifierState) setCaps(e.getModifierState('CapsLock')); };
  const submit = e => { e.preventDefault(); if (!loading) onSubmit(); };
  return (
    <div className="lg">
      <style>{LOGIN_CSS}</style>
      <aside className="lg-brand">
        <div className="lg-logo">
          <div className="lg-mark"><Ico d={I.trip} size={24}/></div>
          <div><div className="lg-co">PGT International</div><div className="lg-sub">(Private) Limited · ERP System v3.0</div></div>
        </div>
        <div className="lg-hero">
          <div className="lg-kick"><i/>Transport ERP</div>
          <h1 className="lg-h1">Every trip, every rupee, <span>in one place.</span></h1>
          <p className="lg-p">Bookings, balances, payroll and invoices for the whole PGT team, on computer and phone.</p>
          <div className="lg-route" aria-hidden="true">
            <svg viewBox="0 0 470 92">
              <defs><linearGradient id="lgGrad" x1="0" x2="1"><stop offset="0" stopColor="#FFC24D"/><stop offset="1" stopColor="#3DE0AC"/></linearGradient></defs>
              <path className="road" d="M14 70 C 120 70, 150 18, 250 22 S 400 60, 456 26" fill="none"/>
              <path className="lit" d="M14 70 C 120 70, 150 18, 250 22 S 400 60, 456 26" fill="none"/>
              <circle cx="14" cy="70" r="6" fill="#FFC24D"/><circle cx="14" cy="70" r="11" fill="#FFC24D" opacity=".18"/>
              <g className="dot"><circle cx="456" cy="26" r="6" fill="#3DE0AC"/><circle cx="456" cy="26" r="11" fill="#3DE0AC" opacity=".18"/></g>
              <g className="tk" transform="translate(456 26)"><animateMotion dur="3.2s" fill="freeze" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.2 0.6 0.35 1" path="M-442 44 C -336 44, -306 -8, -206 -4 S -56 34, 0 0"/><rect x="-13" y="-9" width="26" height="18" rx="6" fill="#fff"/><path d="M-6 -2h7v5h-7zM2 0h3l2 2v1h-5z" fill="#1B2A4A"/></g>
            </svg>
          </div>
          <div className="lg-pins"><div><b>Booked</b>Sahiwal</div><div style={{textAlign:'right'}}><b>Delivered</b>Paid on time</div></div>
          <div className="lg-feats">
            {FEATS.map(([d, c, t, s]) => (
              <div className="lg-feat" key={t}>
                <div className="lg-fi" style={{ background: c + '26', color: c }}><Ico d={d}/></div>
                <div><div className="lg-ft">{t}</div><div className="lg-fs">{s}</div></div>
              </div>
            ))}
          </div>
        </div>
        <div className="lg-foot">{co.address}<br/>{co.phone} · NTN {co.ntn} · {co.bankName} {co.bankNum}</div>
      </aside>
      <main className="lg-side">
        <form className="lg-card" onSubmit={submit} noValidate>
          <div className="lg-hi">{greet()}</div>
          <h2 className="lg-t">Sign in to PGT ERP</h2>
          <div className="lg-tsub">Use the email and password your manager gave you.</div>
          {err && <div className="lg-err" role="alert"><Ico d={I.alert}/><span>{err}</span></div>}
          <label className="lg-lab" htmlFor="lg-em">Email</label>
          <div className="lg-field">
            <span className="lg-ic"><Ico d={I.mail}/></span>
            <input id="lg-em" className="lg-in" type="email" name="email" autoComplete="username" placeholder="name@pgtinternational.com"
              value={em} onChange={e => setEm(e.target.value)} autoFocus={!em}/>
          </div>
          <label className="lg-lab" htmlFor="lg-pw">Password</label>
          <div className="lg-field">
            <span className="lg-ic"><Ico d={I.lock}/></span>
            <input id="lg-pw" className="lg-in" type={show ? 'text' : 'password'} name="password" autoComplete="current-password" placeholder="Your password"
              value={pw} onChange={e => setPw(e.target.value)} onKeyUp={capsCheck} onKeyDown={capsCheck} autoFocus={!!em}/>
            <button type="button" className="lg-eye" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
              <Ico d={show ? I.eyeOff : I.eye}/>
            </button>
          </div>
          {caps && <div className="lg-caps"><Ico d={I.alert} size={15}/>Caps Lock is on</div>}
          <button className="lg-btn" type="submit" disabled={loading}>
            {loading ? <><span className="lg-spin"/>Signing in…</> : <>Sign in<Ico d={I.arrow}/></>}
          </button>
          <div className="lg-safe"><Ico d={I.shield} size={15}/>Your email is remembered on this device</div>
          <div className="lg-help">Trouble signing in? Contact <b>{co.email}</b></div>
        </form>
      </main>
    </div>
  );
}
