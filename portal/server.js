const express = require('express');
const axios = require('axios');
const helmet = require('helmet');
const { authorizeStudent, requireSession, signingKey } = require('../platform/access');
const { observe, health, listen } = require('../platform/runtime');
const { parseStudentId } = require('../src/utils/params');
const { sendSuccess, sendError } = require('../src/utils/response');
const { notFound, errorHandler } = require('../src/middlewares/errorHandler');

function upstream(service, base, path, validate, missingCode) {
  const timeout = Number(process.env.UPSTREAM_TIMEOUT_MS || 3000);
  const cooldown = Number(process.env.CIRCUIT_COOLDOWN_MS || 5000);
  let failures = 0;
  let reopenAt = 0;
  let probing = false;
  const unavailable = () => ({
    status: 502, error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Dịch vụ đang gián đoạn. Vui lòng thử lại.' },
  });

  return async (id, headers) => {
    if (reopenAt > Date.now() || probing) return unavailable();
    const probe = reopenAt !== 0;
    if (probe) probing = true;
    let result;
    try {
      const response = await axios.get(new URL(path(id), base).href, {
        signal: AbortSignal.timeout(timeout), headers, maxRedirects: 0,
        maxContentLength: 1024 * 1024, validateStatus: () => true, proxy: false,
      });
      const body = response.data;
      if (response.status === 200 && body?.success === true && validate(body.data, id)) {
        result = { status: 200, data: body.data };
      } else if (response.status === 404 && body?.success === false && body?.error?.code === missingCode) {
        result = { status: 404, error: { code: missingCode, message: 'Không tìm thấy dữ liệu.' } };
      } else if (response.status >= 500) {
        result = unavailable();
      } else {
        result = { status: 502, error: { code: 'INVALID_UPSTREAM_RESPONSE', message: 'Phản hồi dịch vụ không hợp lệ.' } };
      }
    } catch (error) {
      result = error.code === 'ERR_CANCELED'
        ? { status: 504, error: { code: 'UPSTREAM_TIMEOUT', message: 'Dịch vụ phản hồi quá thời gian.' } }
        : unavailable();
    } finally {
      if (probe) probing = false;
    }
    if (result.status < 500) {
      failures = 0;
      reopenAt = 0;
    } else {
      failures += 1;
      if (probe || failures >= 3) reopenAt = Date.now() + cooldown;
      if (process.env.NODE_ENV !== 'test') console.warn(JSON.stringify({
        timestamp: new Date().toISOString(), service: 'portal', upstream: service,
        correlationId: headers['X-Correlation-ID'], method: 'GET', status: result.status, code: result.error.code,
      }));
    }
    return result;
  };
}

function createPortalApp() {
  signingKey();
  const academic = upstream('academic', process.env.ACADEMIC_API_URL || 'http://127.0.0.1:5001',
    (id) => '/api/v1/students/' + id + '/academic',
    (data, id) => data?.studentId === id && Array.isArray(data.results) && data.summary
      && Number.isFinite(data.summary.passedCredits), 'STUDENT_NOT_FOUND');
  const finance = upstream('finance', process.env.FINANCE_API_URL || 'http://127.0.0.1:5002',
    (id) => '/api/v1/tuition/' + id,
    (data, id) => data?.studentId === id && Array.isArray(data.semesters)
      && data.semesters.every((item) => typeof item?.dueDate === 'string')
      && Number.isFinite(data.summary?.totalDebt) && Number.isFinite(data.summary?.totalPaid), 'TUITION_NOT_FOUND');
  const app = express();
  app.disable('x-powered-by');
  app.use(observe('portal'));
  app.use(helmet());
  health(app, 'portal');
  app.get(['/api/portal/students/:studentId', '/api/v1/portal/students/:studentId',
    '/api/v1/portal/students/:studentId/dashboard'], requireSession, (req, res, next) => {
    try {
      req.params.studentId = parseStudentId(req.params.studentId);
      next();
    } catch (error) {
      next(error);
    }
  }, authorizeStudent('ACADEMIC_ADMIN', 'FINANCE_ADMIN'), async (req, res, next) => {
    try {
      const id = req.params.studentId;
      const headers = { Authorization: req.get('authorization'), 'X-Correlation-ID': req.correlationId };
      const omitted = { status: 403, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền truy cập dữ liệu này.' } };
      const settled = await Promise.allSettled([
        req.user.role === 'FINANCE_ADMIN' ? omitted : academic(id, headers),
        req.user.role === 'ACADEMIC_ADMIN' ? omitted : finance(id, headers),
      ]);
      const [academicResult, financeResult] = settled.map((item) => item.status === 'fulfilled' ? item.value
        : { status: 500, error: { code: 'INTERNAL_ERROR', message: 'Lỗi xử lý yêu cầu.' } });
      const errors = Object.entries({ academic: academicResult, finance: financeResult })
        .filter(([, result]) => result.error)
        .map(([service, result]) => ({ service, status: result.status, ...result.error }));
      const details = { studentId: id, academic: academicResult, finance: financeResult, errors };
      if (academicResult.status === 404) {
        return sendError(res, 404, academicResult.error.code, academicResult.error.message);
      }
      if (academicResult.status !== 200 && financeResult.status !== 200) {
        const result = academicResult.status === 403 ? financeResult : academicResult;
        const status = result.status === 502 && result.error.code === 'UPSTREAM_UNAVAILABLE' ? 503 : result.status;
        return sendError(res, status, result.error.code, result.error.message, details);
      }
      return sendSuccess(res, { ...details, partial: errors.length > 0 });
    } catch (error) {
      next(error);
    }
  });
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  require('../src/config');
  listen(createPortalApp(), 'portal', Number(process.env.PORTAL_PORT || 5000));
}

module.exports = { createPortalApp };
