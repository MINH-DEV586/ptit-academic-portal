process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'ptit-test-key-not-for-runtime-00000001';
process.env.FINANCE_DB_PATH = ':memory:';
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { issueSession } = require('../../platform/access');

test('Finance protects balances and payment mutations, with isolated tables', async (t) => {
  const { default: db } = await import('../../finance-api/src/config/db.js');
  const { seed } = await import('../../finance-api/src/seed.js');
  const { default: app } = await import('../../finance-api/src/app.js');
  seed();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); db.close(); });
  const request = (path, role, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(role && { Authorization: 'Bearer ' + issueSession({ role }, 'SV2022001') }),
      ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const tuition = 'tuition/SV2022001/summary';
  assert.equal((await request(tuition)).status, 401);
  assert.equal((await request(tuition, 'ACADEMIC_ADMIN')).status, 403);
  const balance = await request(tuition, 'STUDENT');
  assert.equal(balance.status, 200);
  const { semesters } = (await balance.json()).data;
  const payment = { tuitionFeeId: semesters[0].tuitionFeeId, amountPaid: 1000, transactionRef: 'FINANCE-TEST' };
  assert.equal((await request('payments', 'STUDENT', payment)).status, 403);
  assert.equal((await request('payments', 'FINANCE_ADMIN', payment)).status, 200);
  assert.equal((await request('payments', 'FINANCE_ADMIN', payment)).status, 409);
  assert.equal((await request('payments/SV2022001', 'STUDENT')).status, 200);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all().map(({ name }) => name), ['payments', 'tuition_fees']);
});
