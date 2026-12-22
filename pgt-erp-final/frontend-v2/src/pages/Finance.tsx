import { useState } from 'react';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { dateLabel, money } from '../lib/format';
import { Badge, Card, EmptyState, Modal, PageHeader, StatCard, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

export function Finance() {
  const [tab, setTab] = useState<'expenses' | 'payroll'>('expenses');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: 'out', amt: '', date: new Date().toISOString().slice(0, 10), note: '' });
  const toast = useToast();
  const expenses = useAsync(() => api.expenses(), [tab]);
  const payroll = useAsync(() => api.payroll(), [tab]);

  const rows = expenses.data || [];
  const total = rows.reduce((s, r) => s + Number(r.amt || 0), 0);

  const add = async () => {
    if (!Number(form.amt)) { toast('Enter a valid amount', 'error'); return; }
    try {
      await api.createExpense({ ...form, amt: Number(form.amt) });
      toast('Expense recorded', 'success'); setOpen(false); setForm({ ...form, amt: '', note: '' }); expenses.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save', 'error'); }
  };

  return <>
    <PageHeader eyebrow="Finance" title="Expenses & payroll" sub="Track cash outflows and monthly payroll runs."
      actions={<>
        <div className="tabbar"><button className={tab === 'expenses' ? 'active' : ''} onClick={() => setTab('expenses')}>Expenses</button><button className={tab === 'payroll' ? 'active' : ''} onClick={() => setTab('payroll')}>Payroll</button></div>
        {tab === 'expenses' && <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" /> Add expense</button>}
      </>} />

    <div className="grid grid-3" style={{ marginBottom: 18 }}>
      <StatCard label="Total expenses" value={money(total)} icon="finance" tone="danger" foot={<span>{rows.length} entries</span>} />
      <StatCard label="Payroll runs" value={payroll.data?.length || 0} icon="receipt" tone="purple" />
      <StatCard label="Latest month" value={payroll.data?.[0]?.month || '—'} icon="calendar" tone="info" />
    </div>

    <Card tight title={tab === 'expenses' ? 'Expense ledger' : 'Payroll history'} desc={tab === 'expenses' ? 'All recorded outflows' : 'Processed monthly runs'}>
      {tab === 'expenses' ? (
        expenses.error ? <EmptyState icon="alert" title="Could not load expenses" text={expenses.error} />
          : expenses.loading ? <TableSkeleton rows={7} />
          : rows.length === 0 ? <EmptyState icon="receipt" title="No expenses yet" text="Record an expense to get started." />
          : <div className="table-wrap"><table>
            <thead><tr><th>Date</th><th>Type</th><th>Note</th><th className="right">Amount</th><th></th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.id}>
              <td className="muted">{dateLabel(r.date)}</td>
              <td><Badge tone={r.type === 'in' ? 'success' : 'danger'} dot>{r.type}</Badge></td>
              <td>{r.note || r.description || '—'}</td>
              <td className="right number"><strong>{money(r.amt)}</strong></td>
              <td><button className="icon-btn" onClick={async () => {
                if (!window.confirm('Delete this expense?')) return;
                try { await api.deleteExpense(String(r.id)); toast('Expense deleted', 'success'); expenses.reload(); }
                catch (e) { toast(e instanceof Error ? e.message : 'Delete failed', 'error'); }
              }}><Icon name="trash" size={15} /></button></td>
            </tr>)}</tbody>
          </table></div>
      ) : (
        payroll.loading ? <TableSkeleton rows={6} />
          : payroll.data?.length ? <div className="table-wrap"><table>
            <thead><tr><th>Month</th><th>Staff</th><th className="right">Gross</th><th className="right">Advances</th><th className="right">Net</th><th>Status</th></tr></thead>
            <tbody>{payroll.data.map(p => <tr key={p.id}>
              <td><strong>{p.month}</strong></td>
              <td>{p.staffCount ?? p.totalStaff ?? '—'}</td>
              <td className="right number">{money(p.gross ?? p.totalGross)}</td>
              <td className="right number">{money(p.advances ?? p.totalAdvances)}</td>
              <td className="right number"><strong>{money(p.net ?? p.totalNet ?? p.amount)}</strong></td>
              <td><Badge tone="success" dot>Processed</Badge></td>
            </tr>)}</tbody>
          </table></div>
          : <EmptyState icon="receipt" title="No payroll runs" text="Process a payroll run from the backend to see it here." />
      )}
    </Card>

    <Modal open={open} onClose={() => setOpen(false)} title="Add expense" footer={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" onClick={add}>Save expense</button></>}>
      <div className="form-grid">
        <div className="field"><label>Amount (PKR)</label><input type="number" className="input" value={form.amt} onChange={e => setForm({ ...form, amt: e.target.value })} /></div>
        <div className="field"><label>Date</label><input type="date" className="input" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></div>
        <div className="field"><label>Type</label><select className="select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option value="out">Outflow</option><option value="in">Inflow</option></select></div>
        <div className="field"><label>Note</label><input className="input" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
      </div>
    </Modal>
  </>;
}
