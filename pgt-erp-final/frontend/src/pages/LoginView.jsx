// Sign-in screen. Looks only: the parent passes the same state and the same
// doLogin that the app has always used, so how sign-in works is unchanged.
import React, { useState } from 'react';

const Ico = ({ d, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const I = {
  truck: <><path d="M3 16.5V7a1.5 1.5 0 0 1 1.5-1.5h9V16.5"/><path d="M13.5 9.5h4l3 3.5v3.5h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></>,
  eyeOff: <><path d="M3 3l18 18"/><path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.3 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>,
  alert: <><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.3" r=".6" fill="currentColor"/></>,
  arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
};

export const LOGIN_CSS = `
.lg{position:relative;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;padding:32px 16px;overflow:hidden;background:#060D1C;font-family:'DM Sans',sans-serif;color:#E8EEF8}
.lg-sky{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.lg-blob{position:absolute;border-radius:50%;filter:blur(80px);opacity:.55;will-change:transform}
.lg-b1{width:52vmax;height:52vmax;left:-14vmax;top:-18vmax;background:radial-gradient(circle,#F59E0B 0%,#F59E0B00 65%);animation:lgDrift1 22s ease-in-out infinite alternate}
.lg-b2{width:48vmax;height:48vmax;right:-16vmax;top:8vmax;background:radial-gradient(circle,#2563EB 0%,#2563EB00 65%);animation:lgDrift2 26s ease-in-out infinite alternate}
.lg-b3{width:40vmax;height:40vmax;left:18vmax;bottom:-22vmax;background:radial-gradient(circle,#14B8A6 0%,#14B8A600 65%);opacity:.35;animation:lgDrift3 30s ease-in-out infinite alternate}
.lg-sky:after{content:"";position:absolute;inset:0;background-image:radial-gradient(#FFFFFF1A 1px,transparent 1px);background-size:26px 26px;mask-image:radial-gradient(ellipse at center,#000 10%,transparent 70%);-webkit-mask-image:radial-gradient(ellipse at center,#000 10%,transparent 70%)}
.lg-road{position:absolute;left:0;right:0;bottom:9%;height:2px;opacity:.5;background:repeating-linear-gradient(90deg,#FFFFFF55 0 26px,transparent 26px 52px);background-size:52px 2px;animation:lgRoad 1.6s linear infinite;mask-image:linear-gradient(90deg,transparent,#000 20%,#000 80%,transparent);-webkit-mask-image:linear-gradient(90deg,transparent,#000 20%,#000 80%,transparent)}
.lg-light{position:absolute;bottom:calc(9% - 3px);left:-10%;width:120px;height:8px;border-radius:8px;background:linear-gradient(90deg,#FFC24D00,#FFC24D);box-shadow:0 0 18px #FFC24D;animation:lgDrive 7s cubic-bezier(.45,0,.55,1) infinite}
.lg-card{position:relative;z-index:1;width:100%;max-width:392px;padding:38px 34px 32px;border-radius:28px;background:linear-gradient(160deg,#FFFFFF14,#FFFFFF08);border:1px solid #FFFFFF1F;box-shadow:0 30px 80px #00000066,inset 0 1px 0 #FFFFFF1A;backdrop-filter:blur(22px) saturate(1.3);-webkit-backdrop-filter:blur(22px) saturate(1.3);animation:lgIn .7s cubic-bezier(.2,.8,.2,1) both}
.lg-card>*{animation:lgIn .6s cubic-bezier(.2,.8,.2,1) both}
.lg-card>*:nth-child(2){animation-delay:.08s}.lg-card>*:nth-child(3){animation-delay:.14s}.lg-card>*:nth-child(4){animation-delay:.2s}.lg-card>*:nth-child(5){animation-delay:.26s}.lg-card>*:nth-child(6){animation-delay:.32s}.lg-card>*:nth-child(7){animation-delay:.38s}
.lg-mark{position:relative;width:62px;height:62px;margin:0 auto 18px}
.lg-mark:before{content:"";position:absolute;inset:-5px;border-radius:22px;background:conic-gradient(from 0deg,#FFC24D,#FB923C,#3DE0AC,#60A5FA,#FFC24D);filter:blur(10px);opacity:.75;animation:lgSpin 6s linear infinite}
.lg-mark span{position:relative;width:100%;height:100%;border-radius:19px;background:linear-gradient(145deg,#FFC24D,#F59E0B);color:#1B1300;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 1px 0 #FFFFFF90;animation:lgFloat 4s ease-in-out infinite}
.lg-t{font-family:'Sora',sans-serif;font-size:23px;font-weight:800;letter-spacing:-.4px;color:#fff;text-align:center}
.lg-s{font-size:14px;color:#9FB0CC;text-align:center;margin:6px 0 28px}
.lg-f{position:relative;margin-bottom:14px}
.lg-in{width:100%;height:56px;border-radius:15px;border:1.5px solid #FFFFFF1F;background:#0A142A99;color:#F1F5F9;font-size:15.5px;padding:20px 48px 6px 16px;outline:none;font-family:inherit;transition:border-color .2s,box-shadow .2s,background .2s;color-scheme:dark}
.lg-in:hover{border-color:#FFFFFF33}
.lg-in:focus{border-color:#FFC24D;box-shadow:0 0 0 4px #FFC24D22;background:#0A142ACC}
.lg-in:-webkit-autofill{-webkit-text-fill-color:#F1F5F9;-webkit-box-shadow:0 0 0 40px #0D1830 inset;caret-color:#F1F5F9}
.lg-lab{position:absolute;left:17px;top:18px;font-size:15px;color:#8496B5;pointer-events:none;transform-origin:left top;transition:transform .2s,color .2s}
.lg-in:focus+.lg-lab,.lg-in:not(:placeholder-shown)+.lg-lab,.lg-in:-webkit-autofill+.lg-lab{transform:translateY(-10px) scale(.76);color:#C9D4E6}
.lg-in:focus+.lg-lab{color:#FFC24D}
.lg-eye{position:absolute;right:8px;top:9px;width:38px;height:38px;border:none;background:transparent;border-radius:11px;color:#8496B5;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s,color .15s}
.lg-eye:hover{background:#FFFFFF12;color:#fff}
.lg-eye:focus-visible{outline:2px solid #FFC24D}
.lg-caps{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#FBBF24;font-weight:600;margin:-6px 0 12px 2px}
.lg-err{display:flex;gap:9px;align-items:center;background:#7F1D1D40;border:1px solid #F8717155;color:#FECACA;border-radius:13px;padding:10px 13px;font-size:13.5px;font-weight:600;margin-bottom:14px;animation:lgShake .4s}
.lg-btn{position:relative;overflow:hidden;width:100%;height:54px;margin-top:8px;border:none;border-radius:15px;cursor:pointer;font-family:'Sora',sans-serif;font-size:15.5px;font-weight:700;color:#1B1300;background:linear-gradient(135deg,#FFC24D,#F59E0B);box-shadow:0 14px 30px #F59E0B40,inset 0 1px 0 #FFFFFF90;display:flex;align-items:center;justify-content:center;gap:9px;transition:transform .15s,box-shadow .15s}
.lg-btn:after{content:"";position:absolute;top:0;left:-60%;width:40%;height:100%;background:linear-gradient(100deg,transparent,#FFFFFF80,transparent);transform:skewX(-20deg);animation:lgShine 4.5s ease-in-out 1.2s infinite}
.lg-btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 18px 36px #F59E0B55,inset 0 1px 0 #FFFFFF90}
.lg-btn:hover:not(:disabled) svg{transform:translateX(3px)}
.lg-btn svg{transition:transform .2s}
.lg-btn:disabled{cursor:wait}
.lg-btn:focus-visible{outline:3px solid #fff;outline-offset:2px}
.lg-spin{width:18px;height:18px;border-radius:50%;border:2.5px solid #1B130033;border-top-color:#1B1300;animation:lgSpin .7s linear infinite}
.lg-foot{position:relative;z-index:1;font-size:12px;color:#6B7FA3;animation:lgIn .6s .5s both}
@keyframes lgIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes lgSpin{to{transform:rotate(360deg)}}
@keyframes lgFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes lgShine{0%{left:-60%}35%,100%{left:130%}}
@keyframes lgRoad{to{background-position:-52px 0}}
@keyframes lgDrive{0%{left:-15%}100%{left:110%}}
@keyframes lgDrift1{to{transform:translate(12vmax,10vmax) scale(1.1)}}
@keyframes lgDrift2{to{transform:translate(-10vmax,8vmax) scale(.9)}}
@keyframes lgDrift3{to{transform:translate(8vmax,-10vmax) scale(1.15)}}
@keyframes lgShake{0%,100%{transform:none}25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
@media (prefers-reduced-motion:reduce){.lg *,.lg *:before,.lg *:after{animation:none !important;transition:none !important}}
@media (max-width:480px){
  .lg{justify-content:flex-start;padding-top:12vh}
  .lg-card{padding:32px 22px 26px;border-radius:24px}
  .lg-in{font-size:16px}
}
`;

export default function LoginView({ em, setEm, pw, setPw, err, loading, onSubmit }) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const capsCheck = e => { if (e.getModifierState) setCaps(e.getModifierState('CapsLock')); };
  const submit = e => { e.preventDefault(); if (!loading) onSubmit(); };
  return (
    <div className="lg">
      <style>{LOGIN_CSS}</style>
      <div className="lg-sky" aria-hidden="true">
        <div className="lg-blob lg-b1"/><div className="lg-blob lg-b2"/><div className="lg-blob lg-b3"/>
        <div className="lg-road"/><div className="lg-light"/>
      </div>
      <form className="lg-card" onSubmit={submit} noValidate>
        <div className="lg-mark"><span><Ico d={I.truck} size={28}/></span></div>
        <h1 className="lg-t">PGT International</h1>
        <div className="lg-s">Sign in to your ERP</div>
        {err && <div className="lg-err" role="alert"><Ico d={I.alert}/><span>{err}</span></div>}
        <div className="lg-f">
          <input id="lg-em" className="lg-in" type="email" name="email" autoComplete="username" placeholder=" "
            value={em} onChange={e => setEm(e.target.value)} autoFocus={!em}/>
          <label className="lg-lab" htmlFor="lg-em">Email</label>
        </div>
        <div className="lg-f">
          <input id="lg-pw" className="lg-in" type={show ? 'text' : 'password'} name="password" autoComplete="current-password" placeholder=" "
            value={pw} onChange={e => setPw(e.target.value)} onKeyUp={capsCheck} onKeyDown={capsCheck} autoFocus={!!em}/>
          <label className="lg-lab" htmlFor="lg-pw">Password</label>
          <button type="button" className="lg-eye" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
            <Ico d={show ? I.eyeOff : I.eye}/>
          </button>
        </div>
        {caps && <div className="lg-caps"><Ico d={I.alert} size={15}/>Caps Lock is on</div>}
        <button className="lg-btn" type="submit" disabled={loading}>
          {loading ? <><span className="lg-spin"/>Signing in…</> : <>Sign in<Ico d={I.arrow}/></>}
        </button>
      </form>
      <div className="lg-foot">© {new Date().getFullYear()} PGT International (Private) Limited</div>
    </div>
  );
}
