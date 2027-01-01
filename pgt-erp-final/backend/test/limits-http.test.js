// Limited Entry users through the real API and a real database: they reach only their own pages,
// see only their heads or provinces, add only, and never see balances.
import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

const url = process.env.TEST_DATABASE_URL;
const safeThrowaway = !!url && ['localhost', '127.0.0.1'].includes(new URL(url).hostname);

if (!safeThrowaway) {
  test('limited users over HTTP (skipped, no throwaway database)', t => t.skip('Set TEST_DATABASE_URL to a localhost Postgres to run this'));
} else {
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
  const { prisma, app } = await import('../server.js');
  const { LIMITED } = await import('../../frontend/src/lib/limits.js');
  const { OFFICE_EXPENSES } = await import('../../frontend/src/lib/companyProfit.js');

  const mubashirLimits = { expenses: { heads: [...OFFICE_EXPENSES, 'Mehar Yasin Medical Camp'] } };
  const basharatLimits = { trips: { provinces: ['Punjab'] } };

  const upsertUser = async (id, email, role, limits = null) => {
    const password = `Test-${id}-pass-1`;
    const passwordHash = await bcrypt.hash(password, 4);
    const data = { role, isActive: true, passwordHash, limits: limits ?? undefined };
    await prisma.user.upsert({
      where: { email },
      update: data,
      create: { id, email, name: id, branch: 'SWL', initials: 'TT', ...data },
    });
    return password;
  };

  test('limited users see and add only what they were given', async t => {
    const server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const made = { expenses: [], trips: [], clients: [], vendors: [], users: [] };
    t.after(async () => {
      await prisma.tripDocument.deleteMany({ where: { tripId: { in: made.trips } } });
      await prisma.auditLog.deleteMany({ where: { tableName: 'trips', recordId: { in: made.trips.map(String) } } }).catch(() => {});
      await prisma.ledgerEntry.deleteMany({ where: { tripId: { in: made.trips } } }).catch(() => {});
      await prisma.trip.deleteMany({ where: { id: { in: made.trips } } });
      await prisma.expense.deleteMany({ where: { id: { in: made.expenses } } });
      await prisma.client.deleteMany({ where: { id: { in: made.clients } } });
      await prisma.vendor.deleteMany({ where: { id: { in: made.vendors } } });
      await prisma.fleet.deleteMany({ where: { reg: { startsWith: 'LIMTEST-' } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { email: { in: made.users } } }).catch(() => {});
      server.close();
      await prisma.$disconnect();
    });

    const call = async (token, method, path, body) => {
      const res = await fetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      let json = null;
      try { json = await res.json(); } catch {}
      return { status: res.status, body: json };
    };
    const login = async (email, password) => {
      const r = await call(null, 'POST', '/v1/auth/login', { email, password });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return r.body;
    };

    const stamp = Date.now();
    const adminPass = await upsertUser('lim-admin', 'lim.admin@example.com', 'Super Admin');
    made.users.push('lim.admin@example.com');
    const admin = (await login('lim.admin@example.com', adminPass)).access_token;

    // The admin makes both users through the Users API, as the Settings page does.
    const bad = await call(admin, 'POST', '/v1/users', { name: 'No Rights', email: `norights.${stamp}`, password: 'Abcdefgh-1', role: LIMITED, limits: {} });
    assert.equal(bad.status, 400);
    const mu = await call(admin, 'POST', '/v1/users', { name: 'Mubashir Test', email: `mubashir.${stamp}`, password: 'Abcdefgh-1', role: LIMITED, limits: { ...mubashirLimits, junk: 1 } });
    assert.equal(mu.status, 201, JSON.stringify(mu.body));
    assert.deepEqual(mu.body.data.limits, mubashirLimits);
    made.users.push(`mubashir.${stamp}`);
    const ba = await call(admin, 'POST', '/v1/users', { name: 'Basharat Test', email: `basharat.${stamp}`, password: 'Abcdefgh-1', role: LIMITED, limits: basharatLimits });
    assert.equal(ba.status, 201);
    made.users.push(`basharat.${stamp}`);

    const muLogin = await login(`mubashir.${stamp}`, 'Abcdefgh-1');
    assert.deepEqual(muLogin.user.limits, mubashirLimits);
    const mubashir = muLogin.access_token;
    const basharat = (await login(`basharat.${stamp}`, 'Abcdefgh-1')).access_token;

    // Entries under other heads, made by the admin.
    const zakat = await call(admin, 'POST', '/v1/expenses', { date: '2026-12-31', cat: 'Charity / Zakat', desc: 'LIMTEST zakat', amt: 7000, type: 'out' });
    assert.equal(zakat.status, 201);
    made.expenses.push(zakat.body.data.id);

    // Mubashir adds under his heads, never under others, and never money coming in.
    const fuel = await call(mubashir, 'POST', '/v1/expenses', { date: '2026-12-31', cat: 'Fuel', desc: 'LIMTEST fuel', amt: 2500, type: 'in', confirmSmall: true });
    assert.equal(fuel.status, 201, JSON.stringify(fuel.body));
    made.expenses.push(fuel.body.data.id);
    assert.equal(fuel.body.data.type, 'out');
    assert.ok(!('balance' in fuel.body.data));
    const camp = await call(mubashir, 'POST', '/v1/expenses', { date: '2026-12-31', cat: 'Mehar Yasin Medical Camp', desc: 'LIMTEST camp', amt: 12000 });
    assert.equal(camp.status, 201);
    made.expenses.push(camp.body.data.id);
    const refused = await call(mubashir, 'POST', '/v1/expenses', { date: '2026-12-31', cat: 'Charity / Zakat', desc: 'LIMTEST no', amt: 5000 });
    assert.equal(refused.status, 403);
    const drawing = await call(mubashir, 'POST', '/v1/expenses', { date: '2026-12-31', cat: 'Drawing - Faiz Ahmed Faiz', desc: 'LIMTEST no', amt: 5000 });
    assert.equal(drawing.status, 403);

    const list = await call(mubashir, 'GET', '/v1/expenses');
    assert.equal(list.status, 200);
    assert.ok(list.body.data.length >= 2);
    assert.ok(list.body.data.every(e => mubashirLimits.expenses.heads.includes(e.cat)), 'only his heads');
    assert.ok(list.body.data.every(e => !('balance' in e)), 'no balance');
    assert.ok(!list.body.data.some(e => e.id === zakat.body.data.id));

    // No edit, no delete, no other page.
    assert.equal((await call(mubashir, 'DELETE', `/v1/expenses/${fuel.body.data.id}`)).status, 403);
    for (const p of ['/v1/trips', '/v1/clients', '/v1/payments', '/v1/reports/dashboard', '/v1/staff', '/v1/assets', '/v1/users', '/v1/admin/audit']) {
      assert.equal((await call(mubashir, 'GET', p)).status, 403, p);
    }
    assert.equal((await call(mubashir, 'POST', '/v1/agent/quick', { q: 'profit' })).status, 403);
    assert.equal((await call(mubashir, 'GET', '/v1/auth/me')).status, 200);

    // Basharat: trips of Punjab only.
    const client = await prisma.client.create({ data: { name: `LIMTEST client ${stamp}`, balance: 999999 } });
    const vendor = await prisma.vendor.create({ data: { name: `LIMTEST vendor ${stamp}` } });
    made.clients.push(client.id); made.vendors.push(vendor.id);
    const trip = (province, reg) => ({
      date: '2026-12-31', client: client.name, broker: vendor.name, vehicle: reg, product: 'Test goods', route: 'Sahiwal to Lahore',
      province, cFreight: 100000, vFreight: 90000, munshiyana: 0, status: 'Booked',
    });
    const sindhByAdmin = await call(admin, 'POST', '/v1/trips', trip('Sindh', `LIMTEST-S${stamp}`));
    assert.equal(sindhByAdmin.status, 201, JSON.stringify(sindhByAdmin.body));
    made.trips.push(sindhByAdmin.body.data.id);

    const punjab = await call(basharat, 'POST', '/v1/trips', trip('Punjab', `LIMTEST-P${stamp}`));
    assert.equal(punjab.status, 201, JSON.stringify(punjab.body));
    made.trips.push(punjab.body.data.id);
    const sindh = await call(basharat, 'POST', '/v1/trips', trip('Sindh', `LIMTEST-X${stamp}`));
    assert.equal(sindh.status, 403);

    const trips = await call(basharat, 'GET', '/v1/trips?all=1');
    assert.equal(trips.status, 200);
    assert.ok(trips.body.data.every(t => t.province === 'Punjab'));
    assert.ok(trips.body.data.some(t => t.id === punjab.body.data.id));
    assert.ok(!trips.body.data.some(t => t.id === sindhByAdmin.body.data.id));
    const asked = await call(basharat, 'GET', '/v1/trips?all=1&province=Sindh');
    assert.equal(asked.body.data.length, 0);
    assert.equal((await call(basharat, 'GET', `/v1/trips/${sindhByAdmin.body.data.id}`)).status, 404);
    assert.equal((await call(basharat, 'GET', `/v1/trips/${punjab.body.data.id}`)).status, 200);
    assert.equal((await call(basharat, 'GET', `/v1/trips/${sindhByAdmin.body.data.id}/documents`)).status, 404);

    // Edit, status, delete are closed.
    assert.equal((await call(basharat, 'PUT', `/v1/trips/${punjab.body.data.id}`, trip('Punjab', `LIMTEST-P${stamp}`))).status, 403);
    assert.equal((await call(basharat, 'PATCH', `/v1/trips/${punjab.body.data.id}/status`, { status: 'In Transit' })).status, 403);
    assert.equal((await call(basharat, 'DELETE', `/v1/trips/${punjab.body.data.id}`)).status, 403);

    // Client and vendor lists for the trip form, with no balances.
    const clients = await call(basharat, 'GET', '/v1/clients');
    assert.equal(clients.status, 200);
    const c = clients.body.data.find(x => x.id === client.id);
    assert.ok(c);
    assert.ok(!('balance' in c) && !('ob' in c));
    const vendors = await call(basharat, 'GET', '/v1/vendors');
    assert.ok(vendors.body.data.every(v => !('balance' in v)));
    for (const p of ['/v1/expenses', `/v1/clients/${client.id}/ledger`, '/v1/payments', '/v1/reports/pnl', '/v1/trips/recycle']) {
      assert.equal((await call(basharat, 'GET', p)).status, 403, p);
    }
    assert.equal((await call(basharat, 'POST', '/v1/clients', { name: `LIMTEST new ${stamp}` })).status, 403);

    // Given trip editing and the Vendors page, as asked for Basharat on Jan 1.
    const more = await call(admin, 'PUT', `/v1/users/${ba.body.data.id}`, { ...ba.body.data, limits: { trips: { provinces: ['Punjab'], edit: true }, vendors: true } });
    assert.equal(more.status, 200, JSON.stringify(more.body));
    assert.deepEqual(more.body.data.limits, { trips: { provinces: ['Punjab'], edit: true }, vendors: true });
    const basharat2 = (await login(`basharat.${stamp}`, 'Abcdefgh-1')).access_token;
    const editPunjab = await call(basharat2, 'PUT', `/v1/trips/${punjab.body.data.id}`, { ...trip('Punjab', `LIMTEST-P${stamp}`), cFreight: 110000, status: 'In Transit' });
    assert.equal(editPunjab.status, 200, JSON.stringify(editPunjab.body));
    assert.equal(editPunjab.body.data.cFreight, 110000);
    assert.equal(editPunjab.body.data.status, 'In Transit');
    const toSindh = await call(basharat2, 'PUT', `/v1/trips/${punjab.body.data.id}`, trip('Sindh', `LIMTEST-P${stamp}`));
    assert.equal(toSindh.status, 403);
    assert.equal((await call(basharat2, 'PUT', `/v1/trips/${sindhByAdmin.body.data.id}`, trip('Punjab', `LIMTEST-S${stamp}`))).status, 404);
    assert.equal((await call(basharat2, 'PATCH', `/v1/trips/${punjab.body.data.id}/status`, { status: 'Delivered' })).status, 200);
    assert.equal((await call(basharat2, 'PATCH', `/v1/trips/${sindhByAdmin.body.data.id}/status`, { status: 'Delivered' })).status, 404);
    assert.equal((await call(basharat2, 'PATCH', `/v1/trips/${punjab.body.data.id}/status`, { status: 'Paid', payment: { amount: 1, date: '2026-12-31', method: 'Cash' } })).status, 403);
    assert.equal((await call(basharat2, 'DELETE', `/v1/trips/${punjab.body.data.id}`)).status, 403);

    const fullVendors = await call(basharat2, 'GET', '/v1/vendors');
    assert.equal(fullVendors.status, 200);
    assert.ok(fullVendors.body.data.some(v => v.id === vendor.id && 'balance' in v), 'balances shown');
    assert.equal((await call(basharat2, 'GET', `/v1/vendors/${vendor.id}/statement`)).status, 200);
    const newVendor = await call(basharat2, 'POST', '/v1/vendors', { name: `LIMTEST added vendor ${stamp}`, confirmSimilar: true, ob: 50000 });
    assert.equal(newVendor.status, 201, JSON.stringify(newVendor.body));
    made.vendors.push(newVendor.body.data.id);
    assert.equal(newVendor.body.data.ob, 0, 'no opening balance from a limited user');
    assert.equal((await call(basharat2, 'PUT', `/v1/vendors/${vendor.id}`, { name: vendor.name, phone: '1' })).status, 403);
    assert.equal((await call(basharat2, 'DELETE', `/v1/vendors/${vendor.id}`)).status, 403);
    assert.equal((await call(basharat2, 'POST', '/v1/payments', { partyType: 'vendor', vendorId: vendor.id, amount: 5, date: '2026-12-31' })).status, 403);
    const clientPay = await prisma.payment.create({ data: { partyType: 'client', clientId: client.id, amount: 3, date: '2026-12-31', method: 'Cash' } });
    const vendorPay = await prisma.payment.create({ data: { partyType: 'vendor', vendorId: vendor.id, amount: 4, date: '2026-12-31', method: 'Cash' } });
    const pays = await call(basharat2, 'GET', '/v1/payments');
    assert.equal(pays.status, 200);
    assert.ok(pays.body.data.every(p => p.partyType === 'vendor'), 'vendor payments only');
    assert.ok(pays.body.data.some(p => p.id === vendorPay.id));
    assert.ok((await call(basharat2, 'GET', '/v1/payments?partyType=client')).body.data.every(p => p.partyType === 'vendor'));
    await prisma.payment.deleteMany({ where: { id: { in: [clientPay.id, vendorPay.id] } } });
    for (const p of ['/v1/expenses', `/v1/clients/${client.id}/ledger`, '/v1/reports/pnl', '/v1/trips/recycle', '/v1/users']) {
      assert.equal((await call(basharat2, 'GET', p)).status, 403, p);
    }

    // A limited user cannot manage users, and the admin's changes keep the limits.
    assert.equal((await call(basharat, 'GET', '/v1/users')).status, 403);
    const edited = await call(admin, 'PUT', `/v1/users/${ba.body.data.id}`, { ...ba.body.data, limits: { trips: { provinces: ['Punjab', 'KPK'] } } });
    assert.equal(edited.status, 200);
    assert.deepEqual(edited.body.data.limits, { trips: { provinces: ['Punjab', 'KPK'] } });
    const promoted = await call(admin, 'PUT', `/v1/users/${ba.body.data.id}`, { ...edited.body.data, role: 'Data Entry' });
    assert.equal(promoted.body.data.limits, null);
  });
}
