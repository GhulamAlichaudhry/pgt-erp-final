import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

const url = process.env.TEST_DATABASE_URL;
let safeThrowaway = false;
if (url) {
  const parsed = new URL(url);
  safeThrowaway = ['localhost', '127.0.0.1'].includes(parsed.hostname);
}
if (!url || !safeThrowaway) {
  test('HTTP authz (skipped, no throwaway database)', (t) => {
    t.skip('Set TEST_DATABASE_URL to a localhost Postgres to run this');
  });
} else {
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
  const { prisma, app } = await import('../server.js');

  async function listen() {
    const server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address();
    return { server, port };
  }

  async function ensureUser(id, email, role) {
    const password = `Test-${role.replace(/\s/g, '')}-pass-1`;
    const passwordHash = await bcrypt.hash(password, 4);
    await prisma.user.upsert({
      where: { email },
      update: { role, isActive: true, passwordHash },
      create: {
        id, email, role, passwordHash, name: role, branch: 'SWL', initials: 'TT', isActive: true,
      },
    });
    return password;
  }

  async function login(port, email, password) {
    const res = await fetch(`http://127.0.0.1:${port}/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' },
      body: JSON.stringify({ email, password }),
    });
    const body = await res.json();
    return { status: res.status, token: body.access_token, body };
  }

  test('reports and wipe follow role rules on the HTTP API', async (t) => {
    const { server, port } = await listen();
    t.after(async () => {
      server.close();
      await prisma.$disconnect();
    });

    const dataEntryPassword = await ensureUser('usr-test-de', 'dataentry.test@example.com', 'Data Entry');
    const viewerPassword = await ensureUser('usr-test-rv', 'viewer.test@example.com', 'Report Viewer');
    const financePassword = await ensureUser('usr-test-mf', 'finance.test@example.com', 'Manager Finance');
    const adminPassword = await ensureUser('usr-test-sa', 'super.test@example.com', 'Super Admin');

    const dataEntry = await login(port, 'dataentry.test@example.com', dataEntryPassword);
    const viewer = await login(port, 'viewer.test@example.com', viewerPassword);
    const finance = await login(port, 'finance.test@example.com', financePassword);
    const admin = await login(port, 'super.test@example.com', adminPassword);
    assert.equal(dataEntry.status, 200);
    assert.equal(viewer.status, 200);

    const pnl = async (token) => fetch(`http://127.0.0.1:${port}/v1/reports/pnl`, {
      headers: { Authorization: `Bearer ${token}`, Origin: 'http://127.0.0.1:5173' },
    });
    assert.equal((await pnl(dataEntry.token)).status, 403);
    assert.equal((await pnl(viewer.token)).status, 200);
    assert.equal((await pnl(finance.token)).status, 200);

    // Actual overview API: gross asset payments and all other outflows must add to the unchanged total.
    const testDesc = 'Test dashboard split only';
    await prisma.expense.createMany({ data: [
      {date:'2030-07-02', cat:'Office Rent', desc:testDesc, amt:50000, type:'out'},
      {date:'2030-07-03', cat:'Vehicle Installment', desc:testDesc, amt:70000, type:'out'},
      {date:'2030-07-04', cat:'Vehicle Installment', desc:testDesc, amt:10000, type:'in'},
      {date:'2030-08-01', cat:'Vehicle Installment', desc:testDesc, amt:90000, type:'out'},
    ] });
    try {
      const overview = await fetch(`http://127.0.0.1:${port}/v1/reports/overview?month=2030-07`, {
        headers:{Authorization:`Bearer ${viewer.token}`,Origin:'http://127.0.0.1:5173'},
      });
      assert.equal(overview.status,200);
      const { data } = await overview.json();
      const row = data.months.find(m => m.key==='2030-07');
      assert.deepEqual([row.exp,row.assetExp,row.otherExp],[120000,70000,50000]);
      assert.equal(data.months.some(m=>m.key==='2030-08'),false);
    } finally { await prisma.expense.deleteMany({ where:{desc:testDesc} }); }

    const blockedOrigin = await fetch(`http://127.0.0.1:${port}/v1/reports/receivables`, {
      headers: { Authorization: `Bearer ${viewer.token}`, Origin: 'https://evil.example' },
    });
    assert.equal(blockedOrigin.status, 403);

    const kept = ['PGT-20200101-0004', 'PGT-20200101-0009'];
    await prisma.taxInvoice.deleteMany({ where: { localNumber: { in: kept } } });
    await prisma.taxInvoice.createMany({
      data: kept.map(localNumber => ({ localNumber, payload: '{}', status: 'draft' })),
    });
    const { allocateLocalNumber, invoiceSuffix } = await import('../lib/invoiceNumber.js');
    const allocated = await Promise.all([
      prisma.$transaction((tx) => allocateLocalNumber(tx, new Date('2026-05-01T00:00:00.000Z'))),
      prisma.$transaction((tx) => allocateLocalNumber(tx, new Date('2026-05-01T00:00:00.000Z'))),
    ]);
    assert.equal(new Set(allocated).size, 2);
    assert.ok(allocated.every(n => invoiceSuffix(n) > 9));
    const unchanged = await prisma.taxInvoice.count({ where: { localNumber: { in: kept } } });
    assert.equal(unchanged, 2);

    const wipe = await fetch(`http://127.0.0.1:${port}/v1/admin/reset-all`, { method: 'POST', headers: { Authorization: `Bearer ${admin.token}` } });
    assert.equal(wipe.status, 404);

    const usersLeft = await prisma.user.count();
    assert.ok(usersLeft >= 4);
  });
}
