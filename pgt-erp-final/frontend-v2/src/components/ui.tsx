import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { useLocalStorage } from '../lib/hooks';

type Tone = 'brand' | 'success' | 'danger' | 'warning' | 'info' | 'purple' | 'neutral';

export function Card({ title, desc, action, children, tight, foot, className = '' }: {
  title?: string; desc?: string; action?: ReactNode; children: ReactNode; tight?: boolean; foot?: ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <header className="card-head">
          <div>
            {title && <h3 className="card-title">{title}</h3>}
            {desc && <p className="card-desc">{desc}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={`card-body${tight ? ' tight' : ''}`}>{children}</div>
      {foot && <footer className="card-foot">{foot}</footer>}
    </section>
  );
}

export function PageHeader({ eyebrow, title, sub, actions }: { eyebrow?: string; title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, icon, tone = 'brand', foot, delta }: {
  label: string; value: ReactNode; icon: IconName; tone?: Tone; foot?: ReactNode; delta?: { value: string; up: boolean };
}) {
  return (
    <div className="card stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className={`stat-icon badge ${tone}`}><Icon name={icon} /></span>
      </div>
      <div className="stat-value number">{value}</div>
      <div className="stat-foot">
        {delta && <span className={`delta ${delta.up ? 'up' : 'down'}`}>{delta.up ? '↑' : '↓'} {delta.value}</span>}
        {foot}
      </div>
    </div>
  );
}

export function Badge({ tone = 'neutral', dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return <span className={`badge ${tone === 'neutral' ? '' : tone}`}>{dot && <span className="dot" />}{children}</span>;
}

export function Skeleton({ height = 12, width, className = '' }: { height?: number | string; width?: number | string; className?: string }) {
  return <div className={`skeleton ${className}`} style={{ height, width }} />;
}

export function StatSkeleton() {
  return <div className="card stat skel-stat"><Skeleton height={12} width="55%" /><Skeleton height={28} width="70%" /><Skeleton height={10} width="40%" /></div>;
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return <div style={{ padding: 18 }}>{Array.from({ length: rows }, (_, i) => <Skeleton key={i} height={16} width={`${92 - i * 6}%`} className="skel-line" />)}</div>;
}

export function EmptyState({ icon = 'box', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={30} />
      <strong>{title}</strong>
      {text && <span>{text}</span>}
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="card-head">
          <h3 className="card-title">{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="card-body">{children}</div>
        {footer && <footer className="card-foot row right">{footer}</footer>}
      </div>
    </div>
  );
}

/* ── Theme ─────────────────────────────────────────────────────── */
type Theme = 'light' | 'dark';
const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({ theme: 'light', toggle: () => {} });
export const useTheme = () => useContext(ThemeContext);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useLocalStorage<Theme>('pgt-theme', 'light');
  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).get('theme');
    if (forced === 'dark' || forced === 'light') setTheme(forced);
  }, [setTheme]);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const toggle = useCallback(() => setTheme(t => (t === 'light' ? 'dark' : 'light')), [setTheme]);
  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/* ── Toasts ────────────────────────────────────────────────────── */
type Toast = { id: number; message: string; kind: 'success' | 'error' | 'info' };
const ToastContext = createContext<(message: string, kind?: Toast['kind']) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, message, kind }]);
    window.setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3800);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <Icon name={t.kind === 'error' ? 'alert' : t.kind === 'success' ? 'check' : 'info'} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
