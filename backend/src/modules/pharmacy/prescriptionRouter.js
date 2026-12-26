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

// Tra cứu & xem chi tiết đơn thuốc (phân quyền theo role trong service)
router.get(
    '/',
    authenToken,
    authorizeRoles('patient', 'doctor', 'pharmacist', 'admin'),
    listPrescriptions
);
router.get(
    '/:id',
    authenToken,
    authorizeRoles('patient', 'doctor', 'pharmacist', 'admin'),
    getPrescriptionById
);

// Bác sĩ kê đơn nháp, chỉnh sửa đơn nháp và phát hành đơn chính thức
router.post('/', authenToken, authorizeRoles('doctor', 'admin'), createPrescription);
router.patch('/:id', authenToken, authorizeRoles('doctor', 'admin'), updatePrescription);
router.post('/:id/issue', authenToken, authorizeRoles('doctor', 'admin'), issuePrescription);

// Cấp phát thuốc theo đơn (hỗ trợ cấp nhiều lần theo FEFO)
router.get(
    '/:id/dispensings',
    authenToken,
    authorizeRoles('patient', 'doctor', 'pharmacist', 'admin'),
    listDispensingsByPrescriptionId
);
router.post(
    '/:id/dispensings',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createDispensing
);

export default router;
