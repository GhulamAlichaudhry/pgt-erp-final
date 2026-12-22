import { useMemo, useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { dateLabel, money } from '../lib/format';
import { computePayrollPreview, DEPTS, POSITIONS } from '../lib/formulas';
import { Badge, Card, EmptyState, Modal, PageHeader, StatCard, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

export function StaffPage() {
  const toast = useToast();
  const [view, setView] = useState<'staff' | 'payroll'>('staff');
  const [edit, setEdit] = useState<Row | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<Row>({});
  const [advFor, setAdvFor] = useState<Row | null>(null);
  const [advForm, setAdvForm] = useState<Row>({ type: 'advance', amount: '', note: '', date: new Date().toISOString().slice(0, 10) });
  const [month, setMonth] = useState(new Date().toLocaleString('en', { month: 'long', year: 'numeric' }));
  const [runLines, setRunLines] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);

  const staff = useAsync(() => api.staff(), []);
  const payroll = useAsync(() => api.payroll(), [view]);
  const advances = useAsync(() => api.staffAdvances(), []);
  const rows = staff.data || [];
  const preview = useMemo(() => computePayrollPreview(rows.filter(e => e.status === 'Active')), [rows]);

  const openForm = (row?: Row) => {
    setEdit(row || null);
    setForm(row ? { ...row } : { name: '', pos: 'Driver', dept: 'Operations', phone: '', salary: 0, advance: 0, deduction: 0, status: 'Active', joinDate: new Date().toISOString().slice(0, 10), bank: '', acc: '' });
    setFormOpen(true);
  };

  const save = async () => {
    if (!String(form.name || '').trim()) { toast('Name is required', 'error'); return; }
    setBusy(true);
    try {
      await api.saveStaff({ ...form, salary: Number(form.salary) || 0, advance: Number(form.advance) || 0, deduction: Number(form.deduction) || 0 }, edit ? String(edit.id) : undefined);
      toast('Staff record saved', 'success'); setFormOpen(false); staff.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save', 'error'); }
    finally { setBusy(false); }
  };

  const remove = async (row: Row) => {
    if (!window.confirm(`Delete ${row.name}?`)) return;
    try { await api.deleteStaff(String(row.id)); toast('Staff deleted', 'success'); staff.reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Delete failed', 'error'); }
  };

  const saveAdvance = async () => {
    if (!advFor || !Number(advForm.amount)) { toast('Enter a valid amount', 'error'); return; }
    setBusy(true);
    try {
      await api.createStaffAdvance({ staffId: advFor.id, date: advForm.date, amount: Math.round(Number(advForm.amount)), type: advForm.type, note: advForm.note || 'Salary advance' });
      toast(advForm.type === 'repayment' ? 'Repayment recorded' : 'Advance given', 'success');
      setAdvFor(null); setAdvForm({ type: 'advance', amount: '', note: '', date: new Date().toISOString().slice(0, 10) });
      staff.reload(); advances.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save advance', 'error'); }
    finally { setBusy(false); }
  };

  const processPayroll = async () => {
    if (!window.confirm(`Process payroll for ${month}? Advances will be cleared and a cash outflow posted.`)) return;
    setBusy(true);
    try {
      await api.processPayroll({ month });
      toast(`Payroll processed: ${money(preview.net)}`, 'success');
      payroll.reload(); staff.reload(); advances.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not process payroll', 'error'); }
    finally { setBusy(false); }
  };

  const exportPayroll = () => {
    const cols = ['id', 'name', 'pos', 'gross', 'advanceDeducted', 'other', 'netPay', 'bank', 'acc'];
    const csv = [cols.join(','), ...preview.rows.map(r => cols.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a'); a.href = url; a.download = `PGT_Payroll_${month.replace(/ /g, '_')}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  return <>
    <PageHeader eyebrow="HR & Admin" title="Staff & payroll" sub="Employees, advances and monthly payroll with canonical deduction rules."
      actions={<>
        <div className="tabbar"><button className={view === 'staff' ? 'active' : ''} onClick={() => setView('staff')}>Staff</button><button className={view === 'payroll' ? 'active' : ''} onClick={() => setView('payroll')}>Payroll</button></div>
        {view === 'staff' && <button className="btn btn-primary" onClick={() => openForm()}><Icon name="plus" /> Add staff</button>}
      </>} />

    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      <StatCard label="Active staff" value={preview.rows.length} icon="clients" tone="brand" />
      <StatCard label="Gross payroll" value={money(preview.gross)} icon="finance" tone="info" />
      <StatCard label="Advances outstanding" value={money(rows.reduce((s, e) => s + Number(e.advance || 0), 0))} icon="activity" tone="warning" foot={<span>{rows.filter(e => Number(e.advance) > Number(e.salary)).length} above salary</span>} />
      <StatCard label="Net payroll" value={money(preview.net)} icon="receipt" tone="success" />
    </div>

    {view === 'staff' ? <Card title="Employees" desc={`${rows.length} records`} tight>
      {staff.loading ? <TableSkeleton rows={8} /> : rows.length === 0 ? <EmptyState icon="clients" title="No staff yet" />
        : <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Name</th><th>Position</th><th>Dept</th><th className="right">Salary</th><th className="right">Advance</th><th className="right">Deduction</th><th>Status</th><th></th></tr></thead>
          <tbody>{rows.map(e => <tr key={e.id}>
            <td className="mono muted">{e.id}</td>
            <td><strong>{e.name}</strong></td>
            <td className="muted">{e.pos || '—'}</td>
            <td className="muted">{e.dept || '—'}</td>
            <td className="right number">{money(e.salary)}</td>
            <td className="right number" style={{ color: Number(e.advance) > Number(e.salary) ? 'var(--danger)' : undefined }}>{money(e.advance)}</td>
            <td className="right number muted">{money(e.deduction)}</td>
            <td><Badge tone={e.status === 'Active' ? 'success' : 'warning'} dot>{e.status}</Badge></td>
            <td><div className="row-actions">
              <button className="btn btn-sm" onClick={() => { setAdvFor(e); setAdvForm({ ...advForm, note: e.advance > e.salary ? 'Advance repayment' : 'Salary advance' }); }}>Advance</button>
              <button className="icon-btn" onClick={() => openForm(e)}><Icon name="edit" size={15} /></button>
              <button className="icon-btn" onClick={() => remove(e)}><Icon name="trash" size={15} /></button>
            </div></td>
          </tr>)}</tbody>
        </table></div>}
    </Card> : <>
      <Card title="Payroll preview" desc="Advance deduction capped at gross − other deductions" tight
        action={<div className="row" style={{ gap: 8 }}><input className="input" style={{ width: 190 }} value={month} onChange={e => setMonth(e.target.value)} /><button className="btn btn-sm" onClick={exportPayroll}>Export</button><button className="btn btn-primary btn-sm" onClick={processPayroll} disabled={busy}>Process payroll</button></div>}>
        {preview.rows.length === 0 ? <EmptyState icon="receipt" title="No active staff" />
          : <div className="table-wrap"><table>
            <thead><tr><th>Name</th><th>Position</th><th className="right">Gross</th><th className="right">Other deduction</th><th className="right">Advance deducted</th><th className="right">Net pay</th><th>Bank</th></tr></thead>
            <tbody>{preview.rows.map(e => <tr key={e.id}>
              <td><strong>{e.name}</strong></td><td className="muted">{e.pos || '—'}</td>
              <td className="right number">{money(e.gross)}</td><td className="right number muted">{money(e.other)}</td>
              <td className="right number">{money(e.advanceDeducted)}</td>
              <td className="right number"><strong>{money(e.netPay)}</strong></td>
              <td className="muted">{e.bank || 'Cash'}</td>
            </tr>)}</tbody>
            <tfoot><tr><td colSpan={2}><strong>TOTAL</strong></td><td className="right number">{money(preview.gross)}</td><td className="right number">{money(preview.other)}</td><td className="right number">{money(preview.advances)}</td><td className="right number"><strong>{money(preview.net)}</strong></td><td /></tr></tfoot>
          </table></div>}
      </Card>
      <div style={{ height: 16 }} />
      <Card title="Payroll history" desc="Processed runs" tight>
        {payroll.loading ? <TableSkeleton rows={4} /> : payroll.data?.length ? <div className="table-wrap"><table>
          <thead><tr><th>Month</th><th>Date</th><th className="right">Gross</th><th className="right">Advances</th><th className="right">Net</th><th>Status</th><th></th></tr></thead>
          <tbody>{payroll.data.map(r => <tr key={r.id}>
            <td><strong>{r.month}</strong></td><td className="muted">{dateLabel(r.date)}</td>
            <td className="right number">{money(r.gross)}</td><td className="right number">{money(r.advances)}</td>
            <td className="right number"><strong>{money(r.net ?? r.paid)}</strong></td>
            <td><Badge tone="success" dot>{r.status || 'Paid'}</Badge></td>
            <td><button className="btn btn-sm" onClick={async () => { const lines = await api.payrollLines(String(r.id)); setRunLines({ ...r, lines }); }}>View lines</button></td>
          </tr>)}</tbody>
        </table></div> : <EmptyState icon="receipt" title="No payroll runs" text="Process a run above to see it here." />}
      </Card>
    </>}

    <Modal open={formOpen} onClose={() => setFormOpen(false)} title={edit ? `Edit ${edit.name}` : 'Add staff'}
      footer={<><button className="btn" onClick={() => setFormOpen(false)}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>Save</button></>}>
      <div className="form-grid">
        <div className="field"><label>Name *</label><input className="input" value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
        <div className="field"><label>Position</label><select className="select" value={form.pos || ''} onChange={e => setForm({ ...form, pos: e.target.value })}><option value="">—</option>{POSITIONS.map(p => <option key={p}>{p}</option>)}</select></div>
        <div className="field"><label>Department</label><select className="select" value={form.dept || 'Operations'} onChange={e => setForm({ ...form, dept: e.target.value })}>{DEPTS.map(d => <option key={d}>{d}</option>)}</select></div>
        <div className="field"><label>Phone</label><input className="input" value={form.phone || ''} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
        <div className="field"><label>Gross salary</label><input type="number" className="input" value={form.salary ?? 0} onChange={e => setForm({ ...form, salary: e.target.value })} /></div>
        <div className="field"><label>Advance balance</label><input type="number" className="input" value={form.advance ?? 0} onChange={e => setForm({ ...form, advance: e.target.value })} /></div>
        <div className="field"><label>Other deduction</label><input type="number" className="input" value={form.deduction ?? 0} onChange={e => setForm({ ...form, deduction: e.target.value })} /></div>
        <div className="field"><label>Status</label><select className="select" value={form.status || 'Active'} onChange={e => setForm({ ...form, status: e.target.value })}><option>Active</option><option>Inactive</option><option>On Leave</option></select></div>
        <div className="field"><label>Bank</label><input className="input" value={form.bank || ''} onChange={e => setForm({ ...form, bank: e.target.value })} /></div>
        <div className="field"><label>Account</label><input className="input" value={form.acc || ''} onChange={e => setForm({ ...form, acc: e.target.value })} /></div>
      </div>
    </Modal>

    <Modal open={!!advFor} onClose={() => setAdvFor(null)} title={`Advance · ${advFor?.name || ''}`}
      footer={<><button className="btn" onClick={() => setAdvFor(null)}>Cancel</button><button className="btn btn-primary" onClick={saveAdvance} disabled={busy}>Save</button></>}>
      <p className="muted" style={{ fontSize: 12 }}>Gross salary: <strong>{money(advFor?.salary)}</strong> · Current advance: <strong>{money(advFor?.advance)}</strong></p>
      <div className="form-grid">
        <div className="field"><label>Type</label><select className="select" value={advForm.type} onChange={e => setAdvForm({ ...advForm, type: e.target.value })}><option value="advance">Give advance</option><option value="repayment">Repayment</option></select></div>
        <div className="field"><label>Amount</label><input type="number" className="input" value={advForm.amount} onChange={e => setAdvForm({ ...advForm, amount: e.target.value })} /></div>
        <div className="field"><label>Date</label><input type="date" className="input" value={advForm.date} onChange={e => setAdvForm({ ...advForm, date: e.target.value })} /></div>
        <div className="field"><label>Note</label><input className="input" value={advForm.note} onChange={e => setAdvForm({ ...advForm, note: e.target.value })} /></div>
      </div>
      {advFor && Number(advForm.amount) > 0 && Number(advFor.advance) + (advForm.type === 'repayment' ? -Number(advForm.amount) : Number(advForm.amount)) > Number(advFor.salary) && <p className="danger-text" style={{ fontSize: 12 }}>Warning: exceeds monthly salary.</p>}
    </Modal>

    <Modal open={!!runLines} onClose={() => setRunLines(null)} title={`Payroll lines · ${runLines?.month || ''}`} footer={<button className="btn" onClick={() => setRunLines(null)}>Close</button>}>
      {runLines?.lines?.length ? <div className="table-wrap"><table><thead><tr><th>Staff</th><th className="right">Gross</th><th className="right">Advance</th><th className="right">Other</th><th className="right">Net</th></tr></thead>
        <tbody>{runLines.lines.map((l: Row) => <tr key={l.id}><td>{l.staffName}</td><td className="right number">{money(l.gross)}</td><td className="right number">{money(l.advanceDeducted)}</td><td className="right number">{money(l.otherDeduction)}</td><td className="right number"><strong>{money(l.net)}</strong></td></tr>)}</tbody></table></div>
        : <EmptyState icon="receipt" title="No lines" />}
    </Modal>
  </>;
}
