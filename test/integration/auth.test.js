process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'ptit-test-key-not-for-runtime-00000001';
process.env.AUTH_ACCOUNTS_JSON = '{}';
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { mkdtempSync, rmSync, rmdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { issueSession } = require('../../platform/access');
const { createAuthApp } = require('../../auth-service/server');

test('Auth persists accounts, checks credentials and keeps hashes private', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ptit-auth-'));
  const dbPath = join(dir, 'auth.db');
  let current;
  async function open() {
    const auth = createAuthApp(dbPath);
    const server = auth.app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    current = { server, close: auth.close };
    return 'http://127.0.0.1:' + server.address().port;
  }
  async function close() {
    if (!current) return;
    await new Promise((resolve) => current.server.close(resolve));
    current.close();
    current = undefined;
  }
  t.after(async () => {
    await close();
    rmSync(dbPath, { force: true });
    rmdirSync(dir);
  });
  let base = await open();
  const admin = issueSession({ role: 'SYSTEM_ADMIN' }, 'ADMIN');
  const request = (path, payload, token) => fetch(base + '/api/v1/auth/' + path, {
    method: payload ? 'POST' : 'GET',
    headers: { ...(payload && { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }) },
    body: payload && JSON.stringify(payload),
  });
  const credentials = { studentId: 'SV2022001', password: 'synthetic-password' };
  assert.equal((await request('accounts', null)).status, 401);
  assert.equal((await request('accounts', { id: credentials.studentId, role: 'STUDENT', password: credentials.password }, admin)).status, 201);
  await close();
  base = await open();
  assert.equal((await request('login', { ...credentials, password: 'wrong' })).status, 401);
  const login = await request('login', credentials);
  assert.equal(login.status, 200);
  assert.equal((await login.json()).data.role, 'STUDENT');
  const accounts = await request('accounts', null, admin);
  assert.deepEqual((await accounts.json()).data, [{ id: credentials.studentId, role: 'STUDENT' }]);
});
