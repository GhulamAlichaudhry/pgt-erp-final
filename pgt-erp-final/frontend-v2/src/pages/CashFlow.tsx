import { useMemo, useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { dateLabel, money } from '../lib/format';
import { buildCashFlowEvents } from '../lib/formulas';
import { Card, EmptyState, Modal, PageHeader, StatCard, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

const CATEGORIES = ['Diesel', 'Office rent', 'Driver advance', 'Toll charges', 'Loading charges', 'Salary', 'Office supplies', 'Other'];
const DIRECTORS = [
  { id: 'director-a', label: 'Director A — Fayyaz', cat: 'Directors Funds' },
  { id: 'director-b', label: 'Director B — Zahoor', cat: 'Directors Funds' },
  { id: 'office', label: 'Office Fund', cat: 'Office Fund' },
];

export function CashFlow() {
  const toast = useToast();
  const [tab, setTab] = useState<'cashflow' | 'directors' | 'breakdown' | 'register'>('cashflow');
  const [month, setMonth] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Row>({ date: new Date().toISOString().slice(0, 10), cat: 'Diesel', desc: '', amt: '', type: 'out', office: 'SWL' });

  const expenses = useAsync(() => api.expenses(), []);
  const payments = useAsync(() => api.payments(), []);
  const clients = useAsync(() => api.clients(), []);
  const vendors = useAsync(() => api.vendors(), []);
  const payroll = useAsync(() => api.payroll(), []);
  const staff = useAsync(() => api.staff(), []);

  const cash = useMemo(() => buildCashFlowEvents({
    expenses: expenses.data || [], payments: payments.data || [],
    clients: clients.data || [], vendors: vendors.data || [],
    payroll: payroll.data || [], staffCount: staff.data?.length || 0,
    month: month || undefined, from: from || undefined, to: to || undefined,
  }), [expenses.data, payments.data, clients.data, vendors.data, payroll.data, staff.data, month, from, to]);

  const add = async () => {
    if (!Number(form.amt)) { toast('Enter a valid amount', 'error'); return; }
    try {
      await api.createExpense({ ...form, amt: Math.round(Number(form.amt)) });
      toast('Expense recorded — cash flow updated', 'success');
      setOpen(false); setForm({ ...form, amt: '', desc: '' }); expenses.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save', 'error'); }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this expense?')) return;
    try { await api.deleteExpense(id); toast('Expense deleted', 'success'); expenses.reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Delete failed', 'error'); }
  };

  const periodLabel = month ? month : from && to ? `${from} → ${to}` : 'All time';
  const catRows = Object.entries(cash.catBreakdown).sort((a, b) => b[1] - a[1]);

  return <>
    <PageHeader eyebrow="Finance" title="Cash flow management" sub={`Daily cash movement, directors' funds and expense register — ${periodLabel}.`}
      actions={<>
        <input type="month" className="input" style={{ width: 155 }} value={month} onChange={e => { setMonth(e.target.value); setFrom(''); setTo(''); }} title="Month" />
        <input type="date" className="input" style={{ width: 145 }} value={from} onChange={e => { setFrom(e.target.value); setMonth(''); }} title="From" />
        <input type="date" className="input" style={{ width: 145 }} value={to} onChange={e => { setTo(e.target.value); setMonth(''); }} title="To" />
        <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" /> Add expense</button>
      </>} />

    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      <StatCard label="Total inflow" value={money(cash.totIn)} icon="up" tone="success" foot={<span>client receipts & cash in</span>} />
      <StatCard label="Total outflow" value={money(cash.totOut)} icon="down" tone="danger" foot={<span>payments, payroll & expenses</span>} />
      <StatCard label="Net cash flow" value={money(cash.netFlow)} icon="finance" tone={cash.netFlow >= 0 ? 'brand' : 'danger'} foot={<span>{periodLabel}</span>} />
      <StatCard label="Cash events" value={cash.events.length} icon="activity" tone="info" foot={<span>running balance tracked</span>} />
    </div>

    <div className="tabbar" style={{ marginBottom: 16 }}>
      <button className={tab === 'cashflow' ? 'active' : ''} onClick={() => setTab('cashflow')}>Daily cash flow</button>
      <button className={tab === 'directors' ? 'active' : ''} onClick={() => setTab('directors')}>Directors & funds</button>
      <button className={tab === 'breakdown' ? 'active' : ''} onClick={() => setTab('breakdown')}>Breakdown</button>
      <button className={tab === 'register' ? 'active' : ''} onClick={() => setTab('register')}>Expense register</button>
    </div>

    {(tab === 'cashflow' || tab === 'register') && <Card title={tab === 'cashflow' ? 'Daily cash flow' : 'Expense register'} desc="Inflow, outflow and running balance" tight>
      {expenses.loading ? <TableSkeleton rows={8} /> : cash.events.length === 0 ? <EmptyState icon="finance" title="No cash events" text="Record an expense or payment to see the cash flow." />
        : <div className="table-wrap"><table>
          <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Source</th><th className="right">Inflow</th><th className="right">Outflow</th><th className="right">Running balance</th>{tab === 'register' && <th></th>}</tr></thead>
          <tbody>{cash.events.map(e => <tr key={e.id}>
            <td className="muted">{dateLabel(e.date)}</td>
            <td>{e.category}</td>
            <td style={{ fontSize: 12 }}>{e.description || '—'}</td>
            <td><span className="muted" style={{ fontSize: 11 }}>{e.source}</span></td>
            <td className="right number" style={{ color: 'var(--success)' }}>{e.type === 'in' ? money(e.amount) : '—'}</td>
            <td className="right number" style={{ color: 'var(--danger)' }}>{e.type === 'out' ? money(e.amount) : '—'}</td>
            <td className="right number"><strong style={{ color: e.runBal >= 0 ? 'var(--text)' : 'var(--danger)' }}>{money(e.runBal)}</strong></td>
            {tab === 'register' && <td>{e.id.startsWith('exp-') && <button className="icon-btn" onClick={() => remove(e.id.replace('exp-', ''))}><Icon name="trash" size={15} /></button>}</td>}
          </tr>)}</tbody>
          <tfoot><tr><td colSpan={4}><strong>Totals</strong></td><td className="right number">{money(cash.totIn)}</td><td className="right number">{money(cash.totOut)}</td><td className="right number"><strong>{money(cash.netFlow)}</strong></td>{tab === 'register' && <td />}</tr></tfoot>
        </table></div>}
    </Card>}

    {tab === 'directors' && <div className="grid grid-3">
      {DIRECTORS.map(d => {
        const entries = (expenses.data || []).filter(e => (e.cat || '') === d.cat || String(e.desc || '').toLowerCase().includes(d.label.split(' ')[0].toLowerCase()));
        const total = entries.reduce((s, e) => s + Number(e.amt || 0), 0);
        const thisMonth = entries.filter(e => String(e.date || '').slice(0, 7) === new Date().toISOString().slice(0, 7)).reduce((s, e) => s + Number(e.amt || 0), 0);
        return <Card key={d.id} title={d.label} desc={`${entries.length} entries`}>
          <div className="stack" style={{ gap: 6 }}>
            <div className="row between"><span className="muted">Total</span><strong className="number" style={{ fontSize: 18 }}>{money(total)}</strong></div>
            <div className="row between"><span className="muted">This month</span><strong className="number">{money(thisMonth)}</strong></div>
          </div>
          <div style={{ marginTop: 12, maxHeight: 240, overflow: 'auto' }}>
            {entries.length ? entries.map(e => <div key={e.id} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
              <span className="muted">{dateLabel(e.date)} · {e.desc || e.cat}</span><strong className="number">{money(e.amt)}</strong>
            </div>) : <p className="muted" style={{ fontSize: 12 }}>No entries yet.</p>}
          </div>
        </Card>;
      })}
    </div>}

    {tab === 'breakdown' && <div className="grid grid-2">
      <Card title="Outflow by category" desc="Where money goes" tight>
        {catRows.length ? <div className="stack" style={{ padding: 16, gap: 12 }}>
          {catRows.map(([cat, amt]) => <div key={cat}>
            <div className="row between" style={{ marginBottom: 5 }}><span>{cat}</span><strong className="number">{money(amt)}</strong></div>
            <div className="heat-bar"><div style={{ width: `${cash.totOut ? (amt / cash.totOut) * 100 : 0}%`, background: 'var(--danger)' }} /></div>
          </div>)}
        </div> : <EmptyState icon="finance" title="No outflows" />}
      </Card>
      <Card title="Cash summary" desc="Sources and net position" tight>
        <div className="stack" style={{ padding: 16, gap: 10 }}>
          {[
            ['Client receipts', cash.events.filter(e => e.category === 'Client Receipt').reduce((s, e) => s + e.amount, 0)],
            ['Cash received', (expenses.data || []).filter(e => e.type === 'in').reduce((s, e) => s + Number(e.amt || 0), 0)],
            ['Vendor payments', cash.events.filter(e => e.category === 'Vendor Payment').reduce((s, e) => s + e.amount, 0)],
            ['Salaries', cash.events.filter(e => e.category === 'Salaries').reduce((s, e) => s + e.amount, 0)],
            ['Total inflow', cash.totIn],
            ['Total outflow', cash.totOut],
            ['Net flow', cash.netFlow],
          ].map(([k, v]) => <div key={String(k)} className="row between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
            <span className={String(k) === 'Net flow' ? 'strong' : 'muted'}>{k}</span>
            <strong className="number" style={{ color: String(k) === 'Net flow' ? (cash.netFlow >= 0 ? 'var(--success)' : 'var(--danger)') : undefined }}>{money(v as number)}</strong>
          </div>)}
        </div>
      </Card>
    </div>}

    <Modal open={open} onClose={() => setOpen(false)} title="Add expense / cash entry"
      footer={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
      <div className="form-grid">
        <div className="field"><label>Date</label><input type="date" className="input" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></div>
        <div className="field"><label>Type</label><select className="select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option value="out">Outflow</option><option value="in">Inflow</option></select></div>
        <div className="field"><label>Category</label><select className="select" value={form.cat} onChange={e => setForm({ ...form, cat: e.target.value })}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
        <div className="field"><label>Office</label><select className="select" value={form.office} onChange={e => setForm({ ...form, office: e.target.value })}><option>SWL</option><option>KHI</option><option>LHR</option></select></div>
        <div className="field"><label>Amount (PKR)</label><input type="number" className="input" value={form.amt} onChange={e => setForm({ ...form, amt: e.target.value })} /></div>
        <div className="field"><label>Description</label><input className="input" value={form.desc} onChange={e => setForm({ ...form, desc: e.target.value })} /></div>
      </div>
    </Modal>
  </>;
}
