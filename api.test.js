const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('./src/db');
const { createApp } = require('./src/app');

let server, base, db;
let adminToken, aliceToken, bobToken, aliceCust, bobCust, aliceAcc, bobAcc;

async function api(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

before(async () => {
  db = openDb(':memory:');
  server = createApp(db).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  adminToken = (await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'admin123' } })).data.token;

  for (const [u, n] of [['alice', 'Alice'], ['bob', 'Bob']]) {
    const r = await api('POST', '/api/auth/register', { body: { username: u, password: 'password123', name: n, email: `${u}@x.com` } });
    assert.equal(r.status, 201);
  }
  const al = await api('POST', '/api/auth/login', { body: { username: 'alice', password: 'password123' } });
  const bo = await api('POST', '/api/auth/login', { body: { username: 'bob', password: 'password123' } });
  aliceToken = al.data.token; bobToken = bo.data.token;
  aliceCust = al.data.user.customerId; bobCust = bo.data.user.customerId;
  aliceAcc = (await api('POST', '/api/accounts', { token: aliceToken, body: { type: 'SAVINGS', initialDeposit: 1000 } })).data;
  bobAcc = (await api('POST', '/api/accounts', { token: bobToken, body: { type: 'CURRENT' } })).data;
});

after(() => { server.close(); db.close(); });

test('login rejects bad credentials and unauthenticated access', async () => {
  assert.equal((await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'nope' } })).status, 401);
  assert.equal((await api('GET', '/api/accounts')).status, 401);
});

test('initial deposit creates balance and a transaction', async () => {
  assert.equal(aliceAcc.balance, 1000);
  const t = await api('GET', `/api/accounts/${aliceAcc.id}/transactions`, { token: aliceToken });
  assert.equal(t.data.length, 1);
  assert.equal(t.data[0].type, 'DEPOSIT');
});

test('deposit and withdraw update balance; overdraft is rejected', async () => {
  let r = await api('POST', '/api/transactions/deposit', { token: aliceToken, body: { accountId: aliceAcc.id, amount: 250.5 } });
  assert.equal(r.data.balance, 1250.5);
  r = await api('POST', '/api/transactions/withdraw', { token: aliceToken, body: { accountId: aliceAcc.id, amount: 50.25 } });
  assert.equal(r.data.balance, 1200.25);
  r = await api('POST', '/api/transactions/withdraw', { token: aliceToken, body: { accountId: aliceAcc.id, amount: 5000 } });
  assert.equal(r.status, 422);
});

test('invalid amounts are rejected', async () => {
  for (const amount of [0, -5, 'abc', 1.234, null]) {
    const r = await api('POST', '/api/transactions/deposit', { token: aliceToken, body: { accountId: aliceAcc.id, amount } });
    assert.equal(r.status, 400, `amount ${amount}`);
  }
});

test('transfer moves money atomically and records both sides', async () => {
  const r = await api('POST', '/api/transactions/transfer', {
    token: aliceToken, body: { fromAccountId: aliceAcc.id, toAccountNumber: bobAcc.account_number, amount: 200, description: 'Rent' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.balance, 1000.25);
  const bob = await api('GET', `/api/accounts/${bobAcc.id}`, { token: bobToken });
  assert.equal(bob.data.balance, 200);
  const hist = await api('GET', `/api/accounts/${bobAcc.id}/transactions`, { token: bobToken });
  assert.equal(hist.data[0].type, 'TRANSFER_IN');
});

test('failed transfer leaves balances unchanged', async () => {
  const before = (await api('GET', `/api/accounts/${aliceAcc.id}`, { token: aliceToken })).data.balance;
  const r = await api('POST', '/api/transactions/transfer', {
    token: aliceToken, body: { fromAccountId: aliceAcc.id, toAccountNumber: bobAcc.account_number, amount: 999999 },
  });
  assert.equal(r.status, 422);
  assert.equal((await api('GET', `/api/accounts/${aliceAcc.id}`, { token: aliceToken })).data.balance, before);
  const same = await api('POST', '/api/transactions/transfer', {
    token: aliceToken, body: { fromAccountId: aliceAcc.id, toAccountNumber: aliceAcc.account_number, amount: 1 },
  });
  assert.equal(same.status, 400);
});

test('customers cannot access or operate on other customers accounts', async () => {
  assert.equal((await api('GET', `/api/accounts/${aliceAcc.id}`, { token: bobToken })).status, 403);
  assert.equal((await api('POST', '/api/transactions/withdraw', { token: bobToken, body: { accountId: aliceAcc.id, amount: 1 } })).status, 403);
  assert.equal((await api('GET', `/api/accounts/${aliceAcc.id}/transactions`, { token: bobToken })).status, 403);
  const list = await api('GET', '/api/accounts', { token: bobToken });
  assert.deepEqual(list.data.map((a) => a.id), [bobAcc.id]);
});

test('admin-only endpoints are protected; admin sees everything', async () => {
  assert.equal((await api('GET', '/api/customers', { token: aliceToken })).status, 403);
  assert.equal((await api('PATCH', `/api/accounts/${aliceAcc.id}/status`, { token: aliceToken, body: { status: 'FROZEN' } })).status, 403);
  assert.equal((await api('GET', '/api/customers', { token: adminToken })).data.length, 2);
  assert.equal((await api('GET', '/api/accounts', { token: adminToken })).data.length, 2);
});

test('frozen accounts block transactions; closing requires zero balance', async () => {
  let r = await api('PATCH', `/api/accounts/${bobAcc.id}/status`, { token: adminToken, body: { status: 'FROZEN' } });
  assert.equal(r.data.status, 'FROZEN');
  r = await api('POST', '/api/transactions/deposit', { token: bobToken, body: { accountId: bobAcc.id, amount: 10 } });
  assert.equal(r.status, 409);
  r = await api('PATCH', `/api/accounts/${bobAcc.id}/status`, { token: adminToken, body: { status: 'CLOSED' } });
  assert.equal(r.status, 409); // balance is 200
  await api('PATCH', `/api/accounts/${bobAcc.id}/status`, { token: adminToken, body: { status: 'ACTIVE' } });
});

test('history filters and CSV statement', async () => {
  const w = await api('GET', `/api/accounts/${aliceAcc.id}/transactions?type=WITHDRAWAL`, { token: aliceToken });
  assert.ok(w.data.every((t) => t.type === 'WITHDRAWAL'));
  const none = await api('GET', `/api/accounts/${aliceAcc.id}/transactions?from=2000-01-01&to=2000-01-02`, { token: aliceToken });
  assert.equal(none.data.length, 0);
  assert.equal((await api('GET', `/api/accounts/${aliceAcc.id}/transactions?type=BOGUS`, { token: aliceToken })).status, 400);

  const csv = await api('GET', `/api/accounts/${aliceAcc.id}/statement.csv`, { token: aliceToken });
  assert.equal(csv.status, 200);
  const lines = csv.data.trim().split('\n');
  assert.equal(lines[0], 'Date,Type,Amount,Balance After,Counterparty Account,Description');
  assert.ok(lines.length >= 5);
});

test('concurrent-style sequential withdrawals never push balance negative', async () => {
  const acc = (await api('POST', '/api/accounts', { token: bobToken, body: { type: 'SAVINGS', initialDeposit: 100 } })).data;
  const results = [];
  for (let i = 0; i < 5; i++) {
    results.push((await api('POST', '/api/transactions/withdraw', { token: bobToken, body: { accountId: acc.id, amount: 30 } })).status);
  }
  assert.deepEqual(results, [201, 201, 201, 422, 422]);
  assert.equal((await api('GET', `/api/accounts/${acc.id}`, { token: bobToken })).data.balance, 10);
});
