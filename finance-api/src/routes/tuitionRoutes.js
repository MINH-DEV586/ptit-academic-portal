import express from 'express';
import access from '../../../platform/access.js';
import { getTuitionsByStudentId } from '../controllers/tuitionController.js';
import { getPaymentsByTuition } from '../controllers/paymentController.js';

const router = express.Router();
const ownStudent = access.authorizeStudent('FINANCE_ADMIN');

router.get('/:studentId', ownStudent, getTuitionsByStudentId);
router.get(['/:studentId/semesters', '/:studentId/summary'], ownStudent, getTuitionsByStudentId);
router.get('/:tuitionFeeId/payments', access.authorizeAdmin('FINANCE_ADMIN'), getPaymentsByTuition);

export default router;
