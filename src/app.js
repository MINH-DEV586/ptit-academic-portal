const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { requireSession, authorizeStudent, authorizeAdmin } = require('./middlewares/access');
const config = require('./config');
const { observe, health } = require('../platform/runtime');
const { getDb } = require('./database');
const ownStudent = authorizeStudent('ACADEMIC_ADMIN');
const adminOnly = authorizeAdmin('ACADEMIC_ADMIN');
const { notFound, errorHandler } = require('./middlewares/errorHandler');
const { router, apiInfo } = require('./routes');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(observe('academic', config.logRequests));
  health(app, 'academic', () => getDb().prepare('SELECT 1').get());
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin === '*' ? '*' : config.corsOrigin.split(',') }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/', apiInfo);
  for (const prefix of ['/api/v1', '/api']) {
    app.use(prefix + '/students/:studentId', requireSession, (req, res, next) => {
      return ['GET', 'HEAD'].includes(req.method) ? ownStudent(req, res, next) : adminOnly(req, res, next);
    });
    app.all(prefix + '/students', requireSession, adminOnly);
    app.use(prefix, (req, res, next) => {
      if (['GET', 'HEAD'].includes(req.method)) return next();
      if (!/^\/(courses|faculties|majors|classes)(\/|$)/i.test(req.path)) return next();
      requireSession(req, res, () => adminOnly(req, res, next));
    });
  }
  app.use('/api/v1', router);
  app.use('/api', router);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
