import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listPrescriptions,
    getPrescriptionById,
    createPrescription,
    updatePrescription,
    issuePrescription,
    createDispensing,
    listDispensingsByPrescriptionId
} from './prescriptionController.js';

const router = express.Router();

// =====================================================================
// 1. TRA CỨU & XEM CHI TIẾT ĐƠN THUỐC (phân quyền dữ liệu theo role trong service)
// =====================================================================
// GET / - Tra cứu danh sách đơn thuốc theo bộ lọc (Quyền: patient, doctor, pharmacist, admin)
router.get(
    '/',
    authenToken,
    authorizeRoles('patient', 'doctor', 'pharmacist', 'admin'),
    listPrescriptions
);
// GET /:id - Xem chi tiết 1 đơn thuốc (Quyền: patient, doctor, pharmacist, admin)
router.get(
    '/:id',
    authenToken,
    authorizeRoles('patient', 'doctor', 'pharmacist', 'admin'),
    getPrescriptionById
);

// =====================================================================
// 2. KÊ ĐƠN, CHỈNH SỬA NHÁP & PHÁT HÀNH ĐƠN THUỐC
// =====================================================================
// POST / - Bác sĩ kê đơn thuốc mới ở trạng thái nháp từ hồ sơ khám (Quyền: doctor, admin)
router.post('/', authenToken, authorizeRoles('doctor', 'admin'), createPrescription);
// PATCH /:id - Chỉnh sửa đơn thuốc đang ở trạng thái nháp (Quyền: doctor, admin)
router.patch('/:id', authenToken, authorizeRoles('doctor', 'admin'), updatePrescription);
// POST /:id/issue - Phát hành đơn thuốc chính thức từ draft -> issued (Quyền: doctor, admin)
router.post('/:id/issue', authenToken, authorizeRoles('doctor', 'admin'), issuePrescription);

// =====================================================================
// 3. CẤP PHÁT THUỐC THEO ĐƠN (hỗ trợ cấp nhiều lần theo FEFO)
// =====================================================================
// GET /:id/dispensings - Lấy lịch sử các phiếu cấp phát của đơn thuốc (Quyền: patient, doctor, pharmacist, admin)
router.get(
    '/:id/dispensings',
    authenToken,
    authorizeRoles('patient', 'doctor', 'pharmacist', 'admin'),
    listDispensingsByPrescriptionId
);
// POST /:id/dispensings - Tạo phiếu cấp phát thuốc theo lô FEFO (Quyền: pharmacist, admin)
router.post(
    '/:id/dispensings',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createDispensing
);

export default router;
