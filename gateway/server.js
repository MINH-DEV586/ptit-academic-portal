const express = require('express');
const http = require('node:http');
const https = require('node:https');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { requireSession, signingKey } = require('../platform/access');
const { observe, listen } = require('../platform/runtime');
const { sendError, sendSuccess } = require('../src/utils/response');
const { notFound, errorHandler } = require('../src/middlewares/errorHandler');

const requestHeaders = ['accept', 'authorization', 'content-type', 'content-length', 'if-none-match'];
const responseHeaders = ['content-type', 'content-length', 'cache-control', 'etag', 'last-modified',
  'ratelimit', 'ratelimit-policy', 'retry-after'];

function proxy(base, service, route, getPath, timeout) {
  const client = base.protocol === 'https:' ? https : http;
  return (req, res) => {
    req.observedEndpoint = route;
    const headers = { 'x-correlation-id': req.correlationId };
    for (const name of requestHeaders) {
      if (req.headers[name] !== undefined) headers[name] = req.headers[name];
    }
    if (service === 'frontend') delete headers.authorization;
    const upstream = client.request(base, { method: req.method, path: getPath(req), headers }, (incoming) => {
      for (const name of responseHeaders) {
        if (incoming.headers[name] !== undefined) res.setHeader(name, incoming.headers[name]);
      }
      res.status(incoming.statusCode);
      incoming.on('error', () => res.destroy());
      incoming.pipe(res);
    });
    const deadline = setTimeout(() => upstream.destroy(Object.assign(new Error('Timeout'), { code: 'TIMEOUT' })), timeout);
    res.once('close', () => {
      clearTimeout(deadline);
      if (!res.writableFinished) upstream.destroy();
    });
    upstream.once('error', (error) => {
      if (res.destroyed) return;
      const timedOut = error.code === 'TIMEOUT';
      const status = timedOut ? 504 : 502;
      const code = timedOut ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE';
      if (process.env.NODE_ENV !== 'test') console.warn(JSON.stringify({
        timestamp: new Date().toISOString(), service: 'gateway', upstream: service,
        correlationId: req.correlationId, method: req.method, endpoint: route, status, code,
      }));
      if (res.headersSent) return res.destroy();
      for (const name of responseHeaders) res.removeHeader(name);
      res.set('Cache-Control', 'no-store');
      return sendError(res, status, code, 'Dịch vụ chưa phản hồi. Vui lòng thử lại.');
    });
    req.pipe(upstream);
  };
}

function createGatewayApp() {
  signingKey();
  const services = Object.fromEntries(Object.entries({
    academic: process.env.ACADEMIC_API_URL || 'http://127.0.0.1:5001',
    finance: process.env.FINANCE_API_URL || 'http://127.0.0.1:5002',
    portal: process.env.PORTAL_API_URL || 'http://127.0.0.1:5000',
    auth: process.env.AUTH_API_URL || 'http://127.0.0.1:5003',
    frontend: process.env.FRONTEND_URL || 'http://127.0.0.1:5004',
  }).map(([key, value]) => [key, new URL(value)]));
  const app = express();
  app.disable('x-powered-by');
  app.use(observe('gateway'));
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.use(cors({
    origin: (process.env.CORS_ORIGIN || '*').split(',').includes('*') ? '*' : process.env.CORS_ORIGIN.split(','),
    exposedHeaders: ['X-Correlation-ID', 'RateLimit', 'RateLimit-Policy'],
  }));
  app.get('/health', (req, res) => res.json({ success: true, service: 'gateway', status: 'ok' }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (req, res) => sendError(res, 429, 'TOO_MANY_REQUESTS', 'Vui lòng thử lại sau.'),
  }));
  const timeout = Number(process.env.GATEWAY_TIMEOUT_MS || 5000);
  const forward = (name, route, getPath = (req) => req.originalUrl) => proxy(services[name], name, route, getPath, timeout);
  app.post('/api/v1/auth/login', rateLimit({ windowMs: 900_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (req, res) => sendError(res, 429, 'TOO_MANY_REQUESTS', 'Vui lòng thử lại sau.'),
  }), forward('auth', '/api/v1/auth/login'));
  app.get('/api/v1/system/status', requireSession, async (req, res) => {
    const targets = { gateway: new URL('http://127.0.0.1:' + req.socket.localPort), ...services };
    const status = await Promise.all(Object.entries(targets).map(async ([service, base]) => {
      const start = performance.now();
      let available = false;
      try {
        const result = await fetch(new URL('/health', base), { signal: AbortSignal.timeout(1500), redirect: 'error',
          headers: { 'X-Correlation-ID': req.correlationId },
        });
        if (result.ok) available = (await result.json()).status === 'ok';
        else await result.body?.cancel();
      } catch {
        available = false;
      }
      return { service, available, responseTimeMs: Math.round(performance.now() - start) };
    }));
    sendSuccess(res, status);
  });
  for (const name of ['auth', 'portal']) {
    app.use('/api/v1/' + name, requireSession, forward(name, '/api/v1/' + name));
  }
  for (const name of ['academic', 'finance']) {
    app.use('/api/v1/' + name, requireSession, forward(name, '/api/v1/' + name, (req) => '/api/v1' + req.url));
  }
  app.use('/api', notFound);
  app.use(forward('frontend', '/'));
  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  require('../src/config');
  listen(createGatewayApp(), 'gateway', Number(process.env.GATEWAY_PORT || 8080));
}

module.exports = { createGatewayApp };
