import { useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { dateLabel, money } from '../lib/format';
import { Badge, Card, EmptyState, Modal, PageHeader, StatCard, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

type Mode = 'client' | 'vendor';

export function Ledgers() {
  const [mode, setMode] = useState<Mode>('client');
  const [selected, setSelected] = useState<Row | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState<Row>({ amount: '', date: new Date().toISOString().slice(0, 10), method: 'Online Transfer', bank: '', ref: '' });
  const toast = useToast();

  // FIX: payables must load vendors, not clients.
  const balances = useAsync(
    () => mode === 'client' ? api.receivables() : api.payables(),
    [mode],
  );
  const statement = useAsync(
    () => selected ? (mode === 'client' ? api.clientStatement(String(selected.id)) : api.vendorStatement(String(selected.id))) : Promise.resolve([]),
    [selected, mode],
  );
  const banks = useAsync(() => api.banks(), []);

  const rows = balances.data?.data || [];
  const total = balances.data?.total || 0;
  const positive = rows.filter(r => Number(r.balance) > 0).length;

  const recordPayment = async () => {
    if (!selected || !Number(payForm.amount)) { toast('Enter a valid amount', 'error'); return; }
    try {
      await api.createPayment({
        partyType: mode,
        [mode === 'client' ? 'clientId' : 'vendorId']: selected.id,
        amount: Math.round(Number(payForm.amount)),
        date: payForm.date, method: payForm.method,
        bank: payForm.bank || '', ref: payForm.ref || '',
      });
      toast('Payment recorded', 'success');
      setPayOpen(false);
      setPayForm({ amount: '', date: new Date().toISOString().slice(0, 10), method: 'Online Transfer', bank: '', ref: '' });
      setSelected(null); balances.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not record payment', 'error'); }
  };

  const exportLedger = () => {
    const entries = statement.data || [];
    if (!entries.length) return;
    const cols = ['date', 'vno', 'desc', 'debit', 'credit', 'balance'];
    const csv = [cols.join(','), ...entries.map((e: Row) => cols.map(c => `"${String(e[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a'); a.href = url; a.download = `pgt-${mode}-ledger-${selected?.id}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader eyebrow="Finance" title="Ledgers" sub="Receivables and payables with canonical running-balance statements."
        actions={<div className="tabbar">
          <button className={mode === 'client' ? 'active' : ''} onClick={() => { setMode('client'); setSelected(null); }}>Receivables</button>
          <button className={mode === 'vendor' ? 'active' : ''} onClick={() => { setMode('vendor'); setSelected(null); }}>Payables</button>
        </div>} />

      <div className="grid grid-3" style={{ marginBottom: 18 }}>
        <StatCard label={mode === 'client' ? 'Total receivable' : 'Total payable'} value={money(total)} icon={mode === 'client' ? 'clients' : 'vendors'} tone={mode === 'client' ? 'info' : 'danger'} foot={<span>across {rows.length} active parties</span>} />
        <StatCard label="Parties with open balance" value={positive} icon="activity" tone="warning" foot={<span>requires attention</span>} />
        <StatCard label="Settled parties" value={rows.length - positive} icon="check" tone="success" foot={<span>zero balance</span>} />
      </div>

      <Card title={mode === 'client' ? 'Client balances' : 'Vendor balances'} desc="Click a party to inspect its statement" tight
        action={<button className="btn btn-sm" onClick={balances.reload}><Icon name="refresh" size={15} /> Refresh</button>}>
        {balances.error ? <EmptyState icon="alert" title="Could not load balances" text={balances.error} action={<button className="btn" onClick={balances.reload}>Retry</button>} />
          : balances.loading ? <TableSkeleton rows={8} />
          : rows.length === 0 ? <EmptyState title="No parties found" text="Add clients or vendors first." />
          : <div className="table-wrap"><table>
            <thead><tr><th>Party</th><th>Contact</th><th>Phone</th><th className="right">Balance</th><th>Status</th><th></th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.id} onClick={() => setSelected(r)} style={{ cursor: 'pointer' }}>
              <td><strong>{r.name}</strong></td>
              <td className="muted">{r.contactPerson || r.email || r.type || '—'}</td>
              <td className="mono muted">{r.phone || '—'}</td>
              <td className="right number"><strong style={{ color: Number(r.balance) > 0 ? (mode === 'client' ? 'var(--success)' : 'var(--danger)') : 'var(--text-3)' }}>{money(r.balance)}</strong></td>
              <td>{Number(r.balance) > 0 ? <Badge tone="warning" dot>Open</Badge> : <Badge tone="success" dot>Settled</Badge>}</td>
              <td><button className="icon-btn" onClick={e => { e.stopPropagation(); setSelected(r); }}><Icon name="eye" size={16} /></button></td>
            </tr>)}</tbody>
          </table></div>}
      </Card>

      {selected && <>
        <div className="drawer-backdrop" onClick={() => setSelected(null)} />
        <aside className="drawer">
          <div className="drawer-head">
            <div><div className="eyebrow">{mode === 'client' ? 'CLIENT' : 'VENDOR'} STATEMENT</div><h2 style={{ fontSize: 19 }}>{selected.name}</h2></div>
            <button className="icon-btn" onClick={() => setSelected(null)}><Icon name="x" /></button>
          </div>
          <div style={{ padding: 22 }}>
            <div className="card stat" style={{ marginBottom: 20 }}>
              <div className="stat-label">Outstanding balance</div>
              <div className="stat-value number">{money(selected.balance)}</div>
            </div>
            <div className="row wrap" style={{ gap: 8, marginBottom: 20 }}>
              <button className="btn btn-primary btn-sm" onClick={() => setPayOpen(true)}><Icon name="plus" size={14} /> Record payment</button>
              <button className="btn btn-sm" onClick={exportLedger}><Icon name="download" size={14} /> Export</button>
            </div>
            <div className="stat-label" style={{ marginBottom: 10 }}>Statement entries</div>
            {statement.loading ? <TableSkeleton rows={5} /> : statement.data?.length ? (
              <div className="table-wrap"><table>
                <thead><tr><th>Date</th><th>Voucher</th><th>Description</th><th className="right">Debit</th><th className="right">Credit</th><th className="right">Balance</th></tr></thead>
                <tbody>{statement.data.map((e: Row) => <tr key={e.id}>
                  <td className="muted">{e.date ? dateLabel(e.date) : '—'}</td>
                  <td className="mono">{e.vno}</td>
                  <td style={{ fontSize: 12 }}>{e.desc}{e.isGST ? ` · GST ${money(e.gstAmount)}` : ''}{e.munshiyana ? ` · Munshiyana ${money(e.munshiyana)}` : ''}</td>
                  <td className="right number">{e.debit ? money(e.debit) : '—'}</td>
                  <td className="right number">{e.credit ? money(e.credit) : '—'}</td>
                  <td className="right number"><strong>{money(e.balance)}</strong></td>
                </tr>)}</tbody>
              </table></div>
            ) : <EmptyState icon="receipt" title="No statement entries" text="Trips and payments will appear here." />}
          </div>
        </aside>
      </>}

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Record payment · ${selected?.name || ''}`} footer={<>
        <button className="btn" onClick={() => setPayOpen(false)}>Cancel</button>
        <button className="btn btn-primary" onClick={recordPayment}>Save payment</button>
      </>}>
        <div className="form-grid">
          <div className="field"><label>Amount (PKR)</label><input type="number" className="input" value={payForm.amount} onChange={e => setPayForm({ ...payForm, amount: e.target.value })} /></div>
          <div className="field"><label>Date</label><input type="date" className="input" value={payForm.date} onChange={e => setPayForm({ ...payForm, date: e.target.value })} /></div>
          <div className="field"><label>Method</label><select className="select" value={payForm.method} onChange={e => setPayForm({ ...payForm, method: e.target.value })}><option>Online Transfer</option><option>Cash</option><option>Cheque</option><option>Bank Draft</option></select></div>
          <div className="field"><label>Bank</label><select className="select" value={payForm.bank} onChange={e => setPayForm({ ...payForm, bank: e.target.value })}><option value="">—</option>{banks.data?.map(b => <option key={b.id} value={b.name}>{b.name}</option>)}</select></div>
          <div className="field"><label>Reference</label><input className="input" value={payForm.ref} onChange={e => setPayForm({ ...payForm, ref: e.target.value })} /></div>
        </div>
      </Modal>
    </>
  );
}
