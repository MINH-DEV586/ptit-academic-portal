import express from 'express';
import { processPayment } from '../controllers/paymentController.js';

import access from '../../../platform/access.js';

const router = express.Router();

router.post('/', access.requireSession, access.authorizeAdmin('FINANCE_ADMIN'), processPayment);

export default router;
