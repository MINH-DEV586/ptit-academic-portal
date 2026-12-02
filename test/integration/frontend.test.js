process.env.NODE_ENV = 'test';
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createFrontendApp } = require('../../frontend/server');

test('Frontend serves the dashboard and same-origin API client', async (t) => {
  const server = createFrontendApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const html = await (await fetch(url)).text();
  for (const id of ['login', 'dashboard', 'payment-history', 'service-status', 'quan-tri']) {
    assert(html.includes('id="' + id + '"'), id);
  }
  const script = await (await fetch(url + '/app.js')).text();
  assert(script.includes("fetch('/api/v1"));
  assert.equal((await fetch(url + '/health')).status, 200);
});
