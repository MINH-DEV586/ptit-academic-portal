import params from '../../../src/utils/params.js';
import response from '../../../src/utils/response.js';
import { tuitionService } from '../services/tuitionService.js';

export function getTuitionsByStudentId(req, res, next) {
  try {
    const studentId = params.parseStudentId(req.params.studentId);
    const { totalDebt, totalPaid, semesters } = tuitionService.getStudentTuitionSummary(studentId);
    return response.sendSuccess(res, { studentId, summary: { totalDebt, totalPaid }, semesters });
  } catch (error) {
    if (error.status === 404) return response.sendError(res, 404, error.code, error.message);
    next(error);
  }
}
