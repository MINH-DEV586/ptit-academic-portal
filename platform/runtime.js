const { randomUUID } = require('node:crypto');

function observe(service, enabled = process.env.NODE_ENV !== 'test') {
  return (req, res, next) => {
    const start = performance.now();
    const id = req.get('x-correlation-id');
    req.correlationId = /^[a-zA-Z0-9-]{1,64}$/.test(id || '') ? id : randomUUID();
    res.set('X-Correlation-ID', req.correlationId);
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    if (enabled) res.once('finish', () => console.log(JSON.stringify({
      timestamp: new Date().toISOString(), service, correlationId: req.correlationId,
      method: req.method, endpoint: req.observedEndpoint || req.route?.path || 'middleware',
      status: res.statusCode, durationMs: Math.round(performance.now() - start),
    })));
    next();
  };
}

function health(app, service, readiness = () => {}) {
  app.get('/health', (req, res) => {
    try {
      readiness();
      res.json({ success: true, service, status: 'ok' });
    } catch {
      res.status(503).json({ success: false, service, status: 'unavailable' });
    }
  });
}

function listen(app, service, port, cleanup = () => {}) {
  const server = app.listen(port, () => console.log(JSON.stringify({ service, port })));
  const shutdown = () => {
    server.close(() => cleanup());
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return server;
}

module.exports = { observe, health, listen };
