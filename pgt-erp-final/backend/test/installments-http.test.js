// Vehicle installments through the real API and a real database: the installment and its Cash Flow entry
// are always made, changed and deleted together, a month cannot be written twice, and only finance roles write.
import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

const url = process.env.TEST_DATABASE_URL;
const safeThrowaway = !!url && ['localhost', '127.0.0.1'].includes(new URL(url).hostname);

if (!safeThrowaway) {
  test('vehicle installments over HTTP (skipped, no throwaway database)', t => t.skip('Set TEST_DATABASE_URL to a localhost Postgres to run this'));
} else {
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
  const { prisma, app } = await import('../server.js');
  const { INSTALLMENT_HEAD } = await import('../../frontend/src/lib/installments.js');
  const { todayIn } = await import('../lib/agent/dates.js');

  const user = async (id, email, role) => {
    const password = `Test-${role.replace(/\s/g, '')}-pass-1`;
    const passwordHash = await bcrypt.hash(password, 4);
    await prisma.user.upsert({
      where: { email },
      update: { role, isActive: true, passwordHash },
      create: { id, email, role, passwordHash, name: role, branch: 'SWL', initials: 'TT', isActive: true },
    });
    return password;
  };

  test('installments and their Cash Flow entries stay together', async t => {
    const server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/v1`;
    const made = [];
    t.after(async () => {
      if (made.length) {
        await prisma.assetInstallment.deleteMany({ where: { assetId: { in: made } } });
        await prisma.expense.deleteMany({ where: { cat: INSTALLMENT_HEAD, desc: { contains: 'Test truck' } } });
        await prisma.vehicleLoan.deleteMany({ where: { assetId: { in: made } } });
        await prisma.asset.deleteMany({ where: { id: { in: made } } });
      }
      server.close();
      await prisma.$disconnect();
    });
    const login = async (email, password) => (await (await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' }, body: JSON.stringify({ email, password }),
    })).json()).access_token;
    const accounts = await login('accounts.inst@example.com', await user('usr-inst-am', 'accounts.inst@example.com', 'Accounts Manager'));
    const ops = await login('ops.inst@example.com', await user('usr-inst-op', 'ops.inst@example.com', 'Operations'));
    const admin = await login('admin.inst@example.com', await user('usr-inst-sa', 'admin.inst@example.com', 'Super Admin'));
    const call = async (token, method, path, body) => {
      const res = await fetch(`${base}${path}`, {
        method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' }, ...(body && { body: JSON.stringify(body) }),
      });
      return { status: res.status, body: await res.json().catch(() => ({})) };
    };

    const asset = await call(ops, 'POST', '/assets', { name: 'Test truck', category: '22 W Vehicle', serial: `TST-${Date.now()}`, cost: 7000000 });
    assert.equal(asset.status, 201);
    const id = asset.body.data.id;
    made.push(id);
    const today = todayIn(), ym = today.slice(0, 7);

    // Loan details: finance roles only
    assert.equal((await call(ops, 'PUT', `/assets/${id}/loan`, { bank: 'Meezan', monthly: 150000 })).status, 403);
    assert.equal((await call(accounts, 'PUT', `/assets/${id}/loan`, { bank: '', monthly: 150000 })).status, 400);
    const loan = await call(accounts, 'PUT', `/assets/${id}/loan`, { bank: 'Meezan Bank', monthly: 150000, months: 36 });
    assert.equal(loan.status, 200);
    assert.equal(loan.body.data.loan.bank, 'Meezan Bank');

    // One installment writes one Cash Flow entry under the installment head
    const body = { forMonth: ym, paidOn: today, amount: 150000, bank: 'ABL 0016' };
    assert.equal((await call(ops, 'POST', `/assets/${id}/installments`, body)).status, 403);
    const first = await call(accounts, 'POST', `/assets/${id}/installments`, body);
    assert.equal(first.status, 201);
    const entry = await prisma.expense.findUnique({ where: { id: first.body.expense.id } });
    assert.deepEqual([entry.cat, entry.amt, entry.type, entry.date, entry.bank], [INSTALLMENT_HEAD, 150000, 'out', today, 'ABL 0016']);
    assert.match(entry.desc, /Test truck/);
    assert.equal(first.body.data.installmentsPaid, 150000);

    // The same month twice is refused, even when sent at the same moment; an extra payment is allowed
    const twice = await Promise.all([1, 2].map(() => call(accounts, 'POST', `/assets/${id}/installments`, body)));
    assert.deepEqual(twice.map(r => r.status), [409, 409]);
    const extra = await call(accounts, 'POST', `/assets/${id}/installments`, { ...body, amount: 20000, extra: true });
    assert.equal(extra.status, 201);
    assert.equal(await prisma.expense.count({ where: { cat: INSTALLMENT_HEAD, desc: { contains: 'Test truck' } } }), 2);

    // Cash Flow cannot delete it on its own
    const lone = await call(accounts, 'DELETE', `/expenses/${entry.id}`);
    assert.equal(lone.status, 409);
    assert.match(lone.body.error, /Asset Management/);

    // A correction changes the Cash Flow entry with it
    const fixed = await call(accounts, 'PUT', `/assets/${id}/installments/${first.body.installment.id}`, { amount: 155000 });
    assert.equal(fixed.status, 200);
    assert.equal((await prisma.expense.findUnique({ where: { id: entry.id } })).amt, 155000);
    assert.equal((await call(accounts, 'PUT', `/assets/${id}/installments/${extra.body.installment.id}`, { extra: false })).status, 409);

    // The record cannot be removed while it has installments
    const remove = await call(admin, 'DELETE', `/assets/${id}`);
    assert.equal(remove.status, 400);
    assert.match(remove.body.error, /installments/);

    // Deleting an installment deletes its Cash Flow entry too, and the history says so
    assert.equal((await call(ops, 'DELETE', `/assets/${id}/installments/${first.body.installment.id}`)).status, 403);
    const gone = await call(accounts, 'DELETE', `/assets/${id}/installments/${first.body.installment.id}`);
    assert.equal(gone.status, 200);
    assert.equal(gone.body.expenseId, entry.id);
    assert.equal(await prisma.expense.findUnique({ where: { id: entry.id } }), null);
    assert.equal(gone.body.data.installmentsPaid, 20000);
    const history = (await call(ops, 'GET', `/assets/${id}/history`)).body.data.map(e => e.detail);
    assert.ok(history.some(d => /^Deleted: Installment for/.test(d) && /Cash Flow entry was deleted too/.test(d)));
    assert.ok(history.some(d => /^Bank loan: Meezan Bank/.test(d)));

    // A vehicle bought from a person: price and down payment, then any amount on any date
    const revo = await call(ops, 'POST', '/assets', { name: 'Test truck Revo', category: 'Car & motorcycle', serial: `RV-${Date.now()}`, cost: 7500000 });
    const rid = revo.body.data.id;
    made.push(rid);
    const recordOnlyDown = await call(accounts, 'PUT', `/assets/${rid}/loan`, { kind: 'person', bank: 'Haji Aslam', price: 7500000, down: { amount: 2000000, paidOn: today, recordOnly: true } });
    assert.equal(recordOnlyDown.status, 200);
    assert.equal(recordOnlyDown.body.expense, null); // already in Cash Flow by hand: nothing new written
    const r1 = recordOnlyDown.body.data;
    assert.deepEqual([r1.loan.kind, r1.loan.price, r1.installments.length, r1.installments[0].kind, r1.installments[0].recordOnly], ['person', 7500000, 1, 'down', true]);
    assert.equal((await call(accounts, 'POST', `/assets/${rid}/installments`, { paidOn: today, amount: 5000, kind: 'down' })).status, 409); // one down payment only
    const p1 = await call(accounts, 'POST', `/assets/${rid}/installments`, { paidOn: today, amount: 300000 });
    const p2 = await call(accounts, 'POST', `/assets/${rid}/installments`, { paidOn: today, amount: 450000 });
    assert.deepEqual([p1.status, p2.status], [201, 201]); // two in one month are fine for a person
    assert.match((await prisma.expense.findUnique({ where: { id: p2.body.expense.id } })).desc, /^Payment to Haji Aslam · PGT-/);
    assert.equal(p2.body.data.installmentsPaid, 2750000);
    // Marking a payment as already in Cash Flow takes its entry out; unmarking writes it back
    const marked = await call(accounts, 'PUT', `/assets/${rid}/installments/${p1.body.installment.id}`, { recordOnly: true });
    assert.equal(marked.status, 200);
    assert.equal(marked.body.expenseId, p1.body.expense.id);
    assert.equal(await prisma.expense.findUnique({ where: { id: p1.body.expense.id } }), null);
    const unmarked = await call(accounts, 'PUT', `/assets/${rid}/installments/${p1.body.installment.id}`, { recordOnly: false });
    assert.equal(unmarked.body.expense.amt, 300000);
    // With payments written, a person cannot become a bank by mistake
    assert.equal((await call(accounts, 'PUT', `/assets/${rid}/loan`, { kind: 'bank', bank: 'HBL', monthly: 1000 })).status, 400);
    assert.equal((await call(accounts, 'PUT', `/assets/${rid}/loan`, { kind: 'person', bank: 'Haji Aslam', price: 7600000 })).status, 200);
    const revoHistory = (await call(ops, 'GET', `/assets/${rid}/history`)).body.data.map(e => e.detail);
    assert.ok(revoHistory.some(d => /^Down payment to Haji Aslam written/.test(d) && /recorded only/.test(d)));
    assert.ok(revoHistory.some(d => /^Bought on installments from Haji Aslam, price Rs 7,600,000/.test(d)));
    // A payment needs the loan details first
    const bare = await call(ops, 'POST', '/assets', { name: 'Test truck bare', category: 'Other' });
    made.push(bare.body.data.id);
    assert.equal((await call(accounts, 'POST', `/assets/${bare.body.data.id}/installments`, { paidOn: today, amount: 1 })).status, 400);

    // Revo's seller/payment history pattern is available to every kind of asset.
    // An old purchase can establish its plan and first verified payment in one request.
    for (const category of ['Building & land', 'Furniture', 'Computers & printers', 'Tools & machinery', 'Custom equipment']) {
      const asset = await call(ops, 'POST', '/assets', { name: `Test truck history ${category}`, category, cost: 100000 });
      assert.equal(asset.status, 201);
      const aid = asset.body.data.id;
      made.push(aid);
      const historical = { paidOn: '2025-02-01', amount: 30000, kind: 'down', recordOnly: true };
      const plan = { kind: 'person', bank: 'Verified seller', price: 100000, initialPayment: historical };
      const invalid = await call(accounts, 'PUT', `/assets/${aid}/loan`, { ...plan, initialPayment: { ...historical, paidOn: 'bad-date' } });
      assert.equal(invalid.status, 400);
      assert.equal(await prisma.vehicleLoan.findUnique({ where: { assetId: aid } }), null);
      const result = await call(accounts, 'PUT', `/assets/${aid}/loan`, plan);
      assert.equal(result.status, 200);
      assert.equal(result.body.expense, null);
      assert.equal(result.body.installment.paidOn, '2025-02-01');
      assert.equal(result.body.data.installmentsPaid, 30000);
      assert.equal((await call(accounts, 'PUT', `/assets/${aid}/loan`, plan)).status, 409);
      const later = await call(accounts, 'POST', `/assets/${aid}/installments`, { paidOn: '2025-03-01', amount: 70000, recordOnly: false });
      assert.equal(later.status, 201);
      assert.deepEqual([later.body.expense.cat, later.body.expense.date, later.body.expense.amt], [INSTALLMENT_HEAD, '2025-03-01', 70000]);
      assert.equal(later.body.data.installmentsPaid, 100000);
    }

    // Everyone who can see assets sees the loan and its installments
    const list = await call(ops, 'GET', '/assets');
    const row = list.body.data.find(a => a.id === id);
    assert.equal(row.loan.monthly, 150000);
    assert.equal(row.installments.length, 1);
  });
}
