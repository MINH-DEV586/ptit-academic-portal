const path = require('node:path');
const express = require('express');
const { observe, health, listen } = require('../platform/runtime');
const { notFound, errorHandler } = require('../src/middlewares/errorHandler');

function createFrontendApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(observe('frontend'));
  health(app, 'frontend');
  app.use(express.static(path.join(__dirname, 'public')));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  require('../src/config');
  listen(createFrontendApp(), 'frontend', Number(process.env.FRONTEND_PORT || 5004));
}

module.exports = { createFrontendApp };
