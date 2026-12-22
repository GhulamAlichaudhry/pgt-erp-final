export const money = (value: unknown, digits = 0): string => {
  const n = Number(value || 0);
  return `PKR ${n.toLocaleString('en-PK', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};

export const compact = (value: unknown): string => {
  const n = Number(value || 0);
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  return n.toFixed(0);
};

export const dateLabel = (value: unknown): string => {
  if (!value) return '—';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const dateTime = (value: unknown): string => {
  if (!value) return '—';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const pct = (value: unknown): string => `${Number(value || 0).toFixed(1)}%`;

export const initials = (name: unknown): string =>
  String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?';

export const statusTone = (status: unknown): 'success' | 'warning' | 'info' | 'danger' | 'purple' | 'brand' => {
  const s = String(status || '').toLowerCase();
  if (['delivered', 'paid', 'active', 'completed', 'approved', 'settled'].includes(s)) return 'success';
  if (['in transit', 'pending', 'partial', 'due'].includes(s)) return 'info';
  if (['booked', 'scheduled', 'on trip', 'draft'].includes(s)) return 'brand';
  if (['overdue', 'cancelled', 'failed', 'rejected', 'inactive'].includes(s)) return 'danger';
  if (['processing', 'review', 'submitted'].includes(s)) return 'warning';
  return 'purple';
};
