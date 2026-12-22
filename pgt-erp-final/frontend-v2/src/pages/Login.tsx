import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/ui';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await login(email.trim(), password);
      toast('Welcome back', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Login failed', 'error');
    } finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <div className="login-art">
        <div className="row" style={{ position: 'relative', zIndex: 1 }}>
          <div className="brand-mark" style={{ width: 38, height: 38, flexBasis: 38 }}>P</div>
          <div><div className="brand-name">PGT <span style={{ color: 'var(--rail-accent)' }}>ERP</span></div><div className="brand-sub">Control Tower 3.0</div></div>
        </div>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div className="eyebrow" style={{ color: 'var(--rail-accent)' }}>ONE PLATFORM · EVERY OPERATION</div>
          <h1>Run your fleet, finance and field in one <span className="accent">connected</span> workspace.</h1>
          <p>Real-time trip visibility, live ledgers, digital invoicing and deterministic intelligence — built for teams that move goods.</p>
        </div>
        <div className="row" style={{ gap: 26, position: 'relative', zIndex: 1, color: 'var(--rail-muted)', fontSize: 12 }}>
          <span className="row"><Icon name="check" size={15} /> Live balances</span>
          <span className="row"><Icon name="check" size={15} /> FBR e-invoicing</span>
          <span className="row"><Icon name="check" size={15} /> AI copilot</span>
        </div>
      </div>
      <div className="login-panel">
        <div className="login-card">
          <div className="eyebrow">SECURE ACCESS</div>
          <h2>Sign in to PGT ERP</h2>
          <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>Use your company account to continue.</p>
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="email">Work email</label>
              <input id="email" className="input" type="email" autoComplete="username" placeholder="you@pgt.com" value={email} onChange={e => setEmail(e.target.value)} required />
            </div>
            <div className="field" style={{ marginTop: 14 }}>
              <label htmlFor="password">Password</label>
              <div style={{ position: 'relative' }}>
                <input id="password" className="input" type={showPass ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} required style={{ paddingRight: 42 }} />
                <button type="button" className="icon-btn" onClick={() => setShowPass(s => !s)} style={{ position: 'absolute', right: 3, top: 1 }} aria-label="Show password"><Icon name="eye" size={16} /></button>
              </div>
            </div>
            <button className="btn btn-primary btn-lg" type="submit" disabled={busy} style={{ width: '100%', marginTop: 22 }}>
              {busy ? 'Signing in…' : 'Sign in'} <Icon name="logout" size={16} />
            </button>
          </form>
          <p className="subtle" style={{ fontSize: 11, marginTop: 20, textAlign: 'center' }}>
            Protected by role-based access · Session stored in this browser only
          </p>
        </div>
      </div>
    </div>
  );
}
