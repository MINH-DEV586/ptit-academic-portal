const express = require('express');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');
const { mkdirSync } = require('node:fs');
const { dirname } = require('node:path');
const { signingKey, requireSession, adminOnly, adminRoles } = require('../platform/access');
const { observe, health, listen } = require('../platform/runtime');
const { sendError, sendSuccess } = require('../src/utils/response');
const { notFound, errorHandler } = require('../src/middlewares/errorHandler');
const { installLogin } = require('./login');

const roles = ['STUDENT', ...adminRoles];
const validId = (id, role) => typeof id === 'string' && (role === 'STUDENT'
  ? /^SV\d{7}$/.test(id) : /^[A-Z0-9_-]{1,32}$/.test(id));

function createAuthApp(file = process.env.AUTH_DB_PATH || './data/auth.db') {
  signingKey();
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, role TEXT NOT NULL, passwordHash TEXT NOT NULL)');
  const insert = db.prepare('INSERT OR IGNORE INTO accounts VALUES (?, ?, ?)');
  const find = db.prepare('SELECT role, passwordHash FROM accounts WHERE id = ?');
  const seeds = Object.entries(JSON.parse(process.env.AUTH_ACCOUNTS_JSON || process.env.PORTAL_ACCOUNTS_JSON || '{}'));
  for (const [id, account] of seeds) {
    const role = account?.role === 'ADMIN' ? 'SYSTEM_ADMIN' : account?.role;
    if (!roles.includes(role) || !validId(id, role)
      || !/^\$2[aby]\$(?:0[4-9]|1[0-4])\$[./A-Za-z0-9]{53}$/.test(account?.passwordHash)) {
      db.close();
      throw new Error('Invalid Auth seed account');
    }
    insert.run(id, role, account.passwordHash);
  }
  const app = express();
  app.disable('x-powered-by');
  app.use(observe('auth'));
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  health(app, 'auth', () => db.prepare('SELECT 1').get());
  installLogin(app, { get: (id) => find.get(id) });
  app.get('/api/v1/auth/accounts', requireSession, adminOnly, (req, res) => {
    sendSuccess(res, db.prepare('SELECT id, role FROM accounts ORDER BY id').all());
  });
  app.post('/api/v1/auth/accounts', requireSession, adminOnly, async (req, res, next) => {
    try {
      const { id, role, password } = req.body || {};
      if (!roles.includes(role) || !validId(id, role) || typeof password !== 'string'
        || Buffer.byteLength(password) < 12 || Buffer.byteLength(password) > 72) {
        return sendError(res, 400, 'INVALID_ACCOUNT', 'Thông tin tài khoản không hợp lệ.');
      }
      const hash = await bcrypt.hash(password, 12);
      if (!insert.run(id, role, hash).changes) return sendError(res, 409, 'ACCOUNT_EXISTS', 'Tài khoản đã tồn tại.');
      return sendSuccess(res, { id, role }, { status: 201 });
    } catch (error) {
      next(error);
    }
  });
  app.use(notFound);
  app.use(errorHandler);
  return { app, close: () => db.close() };
}

if (require.main === module) {
  require('../src/config');
  const { app, close } = createAuthApp();
  listen(app, 'auth', Number(process.env.AUTH_PORT || 5003), close);
}

module.exports = { createAuthApp };
