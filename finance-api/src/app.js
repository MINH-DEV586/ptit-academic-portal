import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import access from '../../platform/access.js';
import config from '../../src/config/index.js';
import errorHandlers from '../../src/middlewares/errorHandler.js';
import tuitionRoutes from './routes/tuitionRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import params from '../../src/utils/params.js';
import response from '../../src/utils/response.js';
import { paymentRepository } from './repositories/paymentRepository.js';

import runtime from '../../platform/runtime.js';
import db from './config/db.js';

const app = express();
app.use(runtime.observe('finance'));
const ownStudent = access.authorizeStudent('FINANCE_ADMIN');

runtime.health(app, 'finance', () => db.prepare('SELECT 1').get());

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: config.corsOrigin === '*' ? '*' : config.corsOrigin.split(',') }));
app.use(express.json({ limit: '100kb' }));

// Các endpoint
app.get('/api/health', (req, res) => {
    res.json({ success: true, service: 'finance-api', status: 'ok' });
});

for (const path of ['/api/tuitions', '/api/v1/tuition']) {
    app.use(path, access.requireSession, tuitionRoutes);
}
for (const path of ['/api/payments', '/api/v1/payments', '/api/v1/payments/simulate']) {
    app.use(path, paymentRoutes);
}
app.get(['/api/v1/payments/:studentId', '/api/v1/payments/:studentId/history'],
    access.requireSession, ownStudent, (req, res) => {
        const id = params.parseStudentId(req.params.studentId);
        response.sendSuccess(res, paymentRepository.getPaymentsByStudentId(id));
    });

// Fallback lỗi 404
app.use((req, res) => {
    res.status(404).json({ success: false, error: { code: 'ROUTE_NOT_FOUND', message: 'Đường dẫn không tồn tại' } });
});

app.use(errorHandlers.errorHandler);

export default app;
