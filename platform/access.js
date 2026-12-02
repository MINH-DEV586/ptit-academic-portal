const jwt = require('jsonwebtoken');
const { sendError } = require('../src/utils/response');

const adminRoles = ['ACADEMIC_ADMIN', 'FINANCE_ADMIN', 'SYSTEM_ADMIN'];
const tokenOptions = { audience: 'ptit-services', issuer: 'ptit-portal' };

function signingKey() {
  const key = process.env.JWT_SECRET;
  if (!key || Buffer.byteLength(key) < 32) throw new Error('JWT_SECRET phải có ít nhất 32 byte.');
  return key;
}

function requireSession(req, res, next) {
  const token = /^Bearer (\S+)$/i.exec(req.get('authorization') || '')?.[1];
  try {
    req.user = jwt.verify(token || '', signingKey(), { ...tokenOptions, algorithms: ['HS256'] });
  } catch {
    return sendError(res, 401, 'UNAUTHORIZED', 'Vui lòng đăng nhập lại.');
  }
  next();
}

function isAdmin(role, domains) {
  return role === 'SYSTEM_ADMIN' || role === 'ADMIN' || domains.includes(role);
}

function authorizeStudent(...domains) {
  return (req, res, next) => {
    if (isAdmin(req.user.role, domains) || (
      req.user.role === 'STUDENT' && req.user.sub === req.params.studentId.toUpperCase()
    )) return next();
    return sendError(res, 403, 'FORBIDDEN', 'Bạn không có quyền truy cập hồ sơ này.');
  };
}

function authorizeAdmin(...domains) {
  return (req, res, next) => {
    if (isAdmin(req.user.role, domains)) return next();
    return sendError(res, 403, 'FORBIDDEN', 'Chức năng dành cho quản trị viên.');
  };
}

const ownStudent = authorizeStudent();
const adminOnly = authorizeAdmin();

function issueSession(account, studentId) {
  return jwt.sign({ role: account.role }, signingKey(), {
    ...tokenOptions, algorithm: 'HS256', subject: studentId, expiresIn: '1h',
  });
}

module.exports = { signingKey, requireSession, ownStudent, adminOnly, issueSession, authorizeStudent, authorizeAdmin, adminRoles };
