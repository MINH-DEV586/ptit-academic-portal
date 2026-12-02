process.env.NODE_ENV = 'test';
process.env.FINANCE_DB_PATH = ':memory:';
process.env.JWT_SECRET = 'ptit-test-key-not-for-runtime-00000001';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, url: 'http://127.0.0.1:' + server.address().port };
}

test('Portal totals, validation and partial results over HTTP', async (t) => {
  const { createApp } = require('../../src/app');
  const { initDb, closeDb } = require('../../src/database');
  initDb(':memory:');
  require('../../src/database/seed').seed();
  const academic = await listen(createApp());
  t.after(() => { academic.server.close(); closeDb(); });
  const { seed } = await import('../../finance-api/src/seed.js');
  const { default: financeDb } = await import('../../finance-api/src/config/db.js');
  const { default: financeApp } = await import('../../finance-api/src/app.js');
  seed();
  seed();
  const finance = await listen(financeApp);
  t.after(() => { finance.server.close(); financeDb.close(); });
  process.env.ACADEMIC_API_URL = academic.url;
  process.env.FINANCE_API_URL = finance.url;
  const bcrypt = require('bcryptjs');
  process.env.PORTAL_ACCOUNTS_JSON = JSON.stringify({
    SV2022001: { role: 'STUDENT', passwordHash: bcrypt.hashSync('test-password', 4) },
  });
  const portal = await listen(require('../../portal/server').createPortalApp());
  t.after(() => portal.server.close());

  const { app: authApp, close } = require('../../auth-service/server').createAuthApp(':memory:');
  const auth = await listen(authApp);
  t.after(() => { auth.server.close(); close(); });
  const login = await fetch(auth.url + '/api/v1/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ studentId: 'SV2022001', password: 'test-password' }),
  });
  assert.equal(login.status, 200);
  const ownToken = (await login.json()).data.token;
  const adminToken = require('../../src/middlewares/access').issueSession({ role: 'ADMIN' }, 'ADMIN');
  const get = async (id, token = adminToken) => {
    const response = await fetch(portal.url + '/api/v1/portal/students/' + id + '/dashboard', {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    return { status: response.status, body: await response.json() };
  };
  assert.equal((await fetch(portal.url + '/health')).status, 200);
  assert.equal((await get('SV2022001', null)).status, 401);
  assert.equal((await get('SV2022002', ownToken)).status, 403);
  assert.equal((await fetch(academic.url + '/api/students/SV2022002', {
    headers: { Authorization: 'Bearer ' + ownToken },
  })).status, 403);
  assert.equal((await fetch(finance.url + '/api/tuitions/SV2022002', {
    headers: { Authorization: 'Bearer ' + ownToken },
  })).status, 403);
  const full = await get('sv2022001', ownToken);
  assert.equal(full.status, 200);
  assert.equal(full.body.data.partial, false);
  assert.equal(full.body.data.academic.data.summary.gpa4, 3.62);
  assert.equal(full.body.data.finance.data.summary.totalDebt, 25000000);
  assert.equal(full.body.data.finance.data.summary.totalPaid, 5000000);
  assert.equal((await get('abc')).status, 400);
  assert.equal((await get('SV9999999')).status, 404);
  const missingTuition = await get('SV2022002');
  assert.equal(missingTuition.body.data.finance.status, 404);
  assert.equal(missingTuition.body.data.academic.status, 200);

  const payment = { tuitionFeeId: full.body.data.finance.data.semesters[0].tuitionFeeId, amountPaid: 1000000, transactionRef: 'TEST-001' };
  const pay = () => fetch(finance.url + '/api/payments', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adminToken },
    body: JSON.stringify(payment),
  });
  assert.equal((await pay()).status, 200);
  assert.equal((await pay()).status, 409);
  assert.equal((await get('SV2022001')).body.data.finance.data.summary.totalDebt, 24000000);
  await new Promise((resolve) => finance.server.close(resolve));
  const unavailable = await get('SV2022001');
  assert.equal(unavailable.status, 200);
  assert.equal(unavailable.body.data.partial, true);
  assert.equal(unavailable.body.data.finance.status, 502);
});
