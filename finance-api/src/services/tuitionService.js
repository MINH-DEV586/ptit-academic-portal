import { AppError } from '../utils/AppError.js';
import { tuitionRepository } from '../repositories/tuitionRepository.js';

export const tuitionService = {
    getStudentTuitionSummary: (studentId) => {
        const tuitions = tuitionRepository.getTuitionsWithPayments(studentId);
        if (!tuitions.length) throw new AppError(404, 'TUITION_NOT_FOUND', 'Chưa có dữ liệu học phí cho sinh viên này');

        const semesters = tuitions.map(item => {
            const remainingAmount = item.totalAmount - item.paidAmount;
            return {
                ...item,
                remainingAmount,
                status: remainingAmount === 0 ? 'PAID' : item.paidAmount === 0 ? 'UNPAID' : 'PARTIAL'
            };
        });

        const totalDebt = semesters.reduce((sum, item) => sum + item.remainingAmount, 0);
        const totalPaid = semesters.reduce((sum, item) => sum + item.paidAmount, 0);

        return { totalDebt, totalPaid, semesters };
    }
};
