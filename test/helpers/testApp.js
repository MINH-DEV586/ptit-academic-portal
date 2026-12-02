process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'ptit-test-key-not-for-runtime-00000001';

const { initDb, closeDb } = require('../../src/database');
const { seed } = require('../../src/database/seed');
const { createApp } = require('../../src/app');
const { issueSession } = require('../../src/middlewares/access');

async function startTestApp() {
  initDb(':memory:');
  seed();

  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const token = issueSession({ role: 'ADMIN' }, 'ADMIN');

  async function request(method, path, body) {
    const hasBody = body !== undefined;
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, ...(hasBody && { 'Content-Type': 'application/json' }) },
      body: hasBody ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
    return { status: res.status, body: await res.json() };
  }

  return {
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    put: (path, body) => request('PUT', path, body),
    patch: (path, body) => request('PATCH', path, body),
    del: (path) => request('DELETE', path),
    stop() {
      server.close();
      server.closeAllConnections?.();
      closeDb();
    },
  };
}

module.exports = { startTestApp };
