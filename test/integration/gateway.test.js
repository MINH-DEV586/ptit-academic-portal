process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'ptit-test-key-not-for-runtime-00000001';
process.env.FINANCE_DB_PATH = ':memory:';
process.env.UPSTREAM_TIMEOUT_MS = '150';
process.env.CIRCUIT_COOLDOWN_MS = '100';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { issueSession } = require('../../platform/access');

async function start(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  return 'http://127.0.0.1:' + server.address().port;
}

test('Gateway deployable services, status, role boundaries and correlation propagation', async (t) => {
  const { initDb, closeDb, getDb } = require('../../src/database');
  initDb(':memory:');
  require('../../src/database/seed').seed();
  t.after(closeDb);
  const { seed } = await import('../../finance-api/src/seed.js');
  const { default: financeDb } = await import('../../finance-api/src/config/db.js');
  seed();
  t.after(() => financeDb.close());
  assert.equal(getDb().prepare("SELECT name FROM sqlite_master WHERE name = 'payments'").get(), undefined);
  assert.equal(financeDb.prepare("SELECT name FROM sqlite_master WHERE name = 'students'").get(), undefined);

  const seen = {};
  async function monitored(name, app) {
    const wrapper = express();
    wrapper.use((req, res, next) => { seen[name] = req.get('x-correlation-id'); next(); });
    wrapper.use(app);
    return start(t, wrapper);
  }
  process.env.ACADEMIC_API_URL = await monitored('academic', require('../../src/app').createApp());
  process.env.FINANCE_API_URL = await monitored('finance', (await import('../../finance-api/src/app.js')).default);
  process.env.PORTAL_API_URL = await monitored('portal', require('../../portal/server').createPortalApp());
  const { app: auth, close } = require('../../auth-service/server').createAuthApp(':memory:');
  t.after(close);
  process.env.AUTH_API_URL = await start(t, auth);
  process.env.FRONTEND_URL = await start(t, require('../../frontend/server').createFrontendApp());
  const gateway = await start(t, require('../../gateway/server').createGatewayApp());

  const admin = issueSession({ role: 'SYSTEM_ADMIN' }, 'ADMIN');
  const academic = issueSession({ role: 'ACADEMIC_ADMIN' }, 'ACADEMIC');
  const finance = issueSession({ role: 'FINANCE_ADMIN' }, 'FINANCE');
  const request = (path, token, body) => fetch(gateway + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Correlation-ID': 'assignment-demo-01', ...(token && { Authorization: 'Bearer ' + token }),
      ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const student = '/api/v1/portal/students/SV2022001';
  assert.equal((await request('/')).status, 200);
  assert.equal((await request('/api/v1/auth/accounts', academic)).status, 403);
  assert.equal((await request('/api/v1/auth/accounts', admin,
    { id: 'SV2022001', role: 'STUDENT', password: 'synthetic-password' })).status, 201);
  const login = await request('/api/v1/auth/login', null, { studentId: 'SV2022001', password: 'synthetic-password' });
  assert.equal(login.status, 200);
  const token = (await login.json()).data.token;
  const response = await request(student, token);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-correlation-id'), 'assignment-demo-01');
  assert.equal((await response.json()).data.partial, false);
  assert.deepEqual(seen, { portal: 'assignment-demo-01', academic: 'assignment-demo-01', finance: 'assignment-demo-01' });

  assert.equal((await request('/api/v1/academic/students/SV2022001/results', token)).status, 200);
  assert.equal((await request('/api/v1/finance/payments/SV2022001', token)).status, 200);
  assert.equal((await request('/api/v1/finance/tuition/SV2022001', academic)).status, 403);
  assert.equal((await request('/api/v1/academic/students/SV2022001', finance)).status, 403);
  assert.equal((await (await request(student, academic)).json()).data.finance.status, 403);
  assert.equal((await (await request(student, finance)).json()).data.academic.status, 403);
  const status = (await (await request('/api/v1/system/status', token)).json()).data;
  assert.equal(status.length, 6);
  assert(status.every((service) => service.available && service.responseTimeMs >= 0));
});

test('Portal handles upstream timeouts, invalid responses, open circuits and recovery', async (t) => {
  let academic = 'ok';
  let finance = 'ok';
  let academicCalls = 0;
  const academicApp = express();
  const financeApp = express();
  function reply(mode, res, data) {
    if (mode === 'slow') return;
    if (mode === 'down') return res.sendStatus(503);
    if (mode === 'invalid') return res.json({ success: true, data: { studentId: 'SV2022002' } });
    res.json({ success: true, data: { studentId: 'SV2022001', ...data } });
  }
  academicApp.get('/api/v1/students/:id/academic', (req, res) => {
    academicCalls += 1;
    reply(academic, res, { results: [], summary: { passedCredits: 0 } });
  });
  financeApp.get('/api/v1/tuition/:id', (req, res) => {
    reply(finance, res, { semesters: [], summary: { totalDebt: 0, totalPaid: 0 } });
  });
  process.env.ACADEMIC_API_URL = await start(t, academicApp);
  process.env.FINANCE_API_URL = await start(t, financeApp);
  const portal = await start(t, require('../../portal/server').createPortalApp());
  const token = issueSession({ role: 'STUDENT' }, 'SV2022001');
  const load = async () => {
    const response = await fetch(portal + '/api/v1/portal/students/SV2022001', {
      headers: { Authorization: 'Bearer ' + token },
    });
    return { status: response.status, body: await response.json() };
  };
  academic = 'slow';
  assert.equal((await load()).body.data.academic.error.code, 'UPSTREAM_TIMEOUT');
  academic = 'invalid';
  assert.equal((await load()).body.data.academic.error.code, 'INVALID_UPSTREAM_RESPONSE');
  academic = 'down';
  finance = 'down';
  assert.equal((await load()).status, 503);
  assert.equal((await load()).status, 503);
  assert.equal(academicCalls, 3);
  academic = 'ok';
  finance = 'ok';
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal((await load()).body.data.partial, false);
  assert.equal(academicCalls, 4);
});
