const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const { sendError, sendSuccess } = require('../src/utils/response');
const { issueSession } = require('../platform/access');

function installLogin(app, accounts) {
  const dummyHash = bcrypt.hashSync('invalid-account', 12);
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (req, res) => sendError(res, 429, 'TOO_MANY_REQUESTS', 'Thử đăng nhập lại sau.'),
  });

  app.post('/api/v1/auth/login', limit, async (req, res, next) => {
    try {
      const { studentId, password } = req.body || {};
      if (typeof studentId !== 'string' || studentId.length > 32
        || typeof password !== 'string' || !password.length || Buffer.byteLength(password) > 72) {
        return sendError(res, 400, 'INVALID_LOGIN', 'Thông tin đăng nhập không hợp lệ.');
      }
      const id = studentId.trim().toUpperCase();
      const account = accounts.get(id);
      const verified = await bcrypt.compare(password, account?.passwordHash || dummyHash);
      if (!verified || !account) return sendError(res, 401, 'INVALID_CREDENTIALS', 'Mã đăng nhập hoặc mật khẩu không đúng.');
      res.set('Cache-Control', 'no-store');
      return sendSuccess(res, { token: issueSession(account, id), studentId: id, role: account.role });
    } catch (error) {
      next(error);
    }
  });
}

module.exports = { installLogin };
