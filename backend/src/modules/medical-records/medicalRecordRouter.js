import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    searchIcd10Codes,
    getPatientClinicalSummary,
    listMedicalRecords,
    createMedicalRecord,
    getMedicalRecordById,
    updateMedicalRecord,
    confirmMedicalRecord,
    addDiagnosisToRecord,
    deleteDiagnosis,
    listLabOrdersForRecord,
    createLabOrder,
    updateLabOrderResult
} from './medicalRecordController.js';

const router = express.Router();

// 1. Danh mục mã bệnh ICD-10
router.get(
    '/icd10',
    authenToken,
    authorizeRoles('doctor', 'receptionist', 'pharmacist', 'admin'),
    searchIcd10Codes
);

// 2. Tóm tắt lâm sàng nhanh của bệnh nhân cho bác sĩ trước/trong khi khám (đặt TRƯỚC /medical-records/:id)
router.get(
    '/medical-records/patients/:patientId/summary',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    getPatientClinicalSummary
);
router.get(
    '/doctors/patients/:patientId/summary',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    getPatientClinicalSummary
);

// 3. Hồ sơ khám bệnh (medical_records & record_revisions) + alias /exams & /doctor/history
router.get(
    '/doctor/history',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    listMedicalRecords
);
router.get(
    '/medical-records',
    authenToken,
    authorizeRoles('patient', 'doctor', 'admin'),
    listMedicalRecords
);
router.post(
    '/medical-records',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    createMedicalRecord
);
router.post(
    '/exams',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    createMedicalRecord
);
router.get(
    '/medical-records/:id',
    authenToken,
    authorizeRoles('patient', 'doctor', 'admin'),
    getMedicalRecordById
);
router.get(
    '/exams/:id',
    authenToken,
    authorizeRoles('patient', 'doctor', 'admin'),
    getMedicalRecordById
);
router.patch(
    '/medical-records/:id',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    updateMedicalRecord
);
router.patch(
    '/exams/:id',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    updateMedicalRecord
);
router.post(
    '/medical-records/:id/confirm',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    confirmMedicalRecord
);
router.post(
    '/exams/:id/confirm',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    confirmMedicalRecord
);

// 4. Chẩn đoán ICD-10 (record_diagnoses)
router.post(
    '/medical-records/:id/diagnoses',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    addDiagnosisToRecord
);
router.delete(
    '/record-diagnoses/:id',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    deleteDiagnosis
);

// 5. Chỉ định & kết quả cận lâm sàng (lab_orders)
router.get(
    '/medical-records/:id/lab-orders',
    authenToken,
    authorizeRoles('patient', 'doctor', 'receptionist', 'admin'),
    listLabOrdersForRecord
);
router.post(
    '/medical-records/:id/lab-orders',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    createLabOrder
);
router.patch(
    '/lab-orders/:id/result',
    authenToken,
    authorizeRoles('doctor', 'receptionist', 'admin'),
    updateLabOrderResult
);

export default router;
