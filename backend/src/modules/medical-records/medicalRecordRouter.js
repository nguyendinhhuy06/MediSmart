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
// GET /api/icd10 | Quyền: doctor, receptionist, pharmacist, admin | Mục đích: tra cứu danh mục mã bệnh ICD-10
router.get(
    '/icd10',
    authenToken,
    authorizeRoles('doctor', 'receptionist', 'pharmacist', 'admin'),
    searchIcd10Codes
);

// 2. Tóm tắt lâm sàng nhanh của bệnh nhân cho bác sĩ trước/trong khi khám (đặt TRƯỚC /medical-records/:id)
// GET /api/medical-records/patients/:patientId/summary | Quyền: doctor, admin | Mục đích: xem tóm tắt dị ứng, bệnh nền, sinh hiệu, đơn gần nhất và 5 lần khám gần nhất
router.get(
    '/medical-records/patients/:patientId/summary',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    getPatientClinicalSummary
);
// GET /api/doctors/patients/:patientId/summary | Quyền: doctor, admin | Mục đích: alias xem tóm tắt lâm sàng nhanh của bệnh nhân
router.get(
    '/doctors/patients/:patientId/summary',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    getPatientClinicalSummary
);

// 3. Hồ sơ khám bệnh (medical_records & record_revisions) + alias /exams & /doctor/history
// GET /api/doctor/history | Quyền: doctor, admin | Mục đích: lấy lịch sử hồ sơ khám bệnh của bác sĩ
router.get(
    '/doctor/history',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    listMedicalRecords
);
// GET /api/medical-records | Quyền: patient, doctor, admin | Mục đích: tra cứu danh sách hồ sơ khám theo vai trò và bộ lọc
router.get(
    '/medical-records',
    authenToken,
    authorizeRoles('patient', 'doctor', 'admin'),
    listMedicalRecords
);
// POST /api/medical-records | Quyền: doctor, admin | Mục đích: tạo mới hồ sơ khám bệnh ở trạng thái nháp (draft)
router.post(
    '/medical-records',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    createMedicalRecord
);
// POST /api/exams | Quyền: doctor, admin | Mục đích: alias tạo mới hồ sơ khám bệnh
router.post(
    '/exams',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    createMedicalRecord
);
// GET /api/medical-records/:id | Quyền: patient, doctor, admin | Mục đích: xem chi tiết hồ sơ khám bệnh
router.get(
    '/medical-records/:id',
    authenToken,
    authorizeRoles('patient', 'doctor', 'admin'),
    getMedicalRecordById
);
// GET /api/exams/:id | Quyền: patient, doctor, admin | Mục đích: alias xem chi tiết hồ sơ khám bệnh
router.get(
    '/exams/:id',
    authenToken,
    authorizeRoles('patient', 'doctor', 'admin'),
    getMedicalRecordById
);
// PATCH /api/medical-records/:id | Quyền: doctor, admin | Mục đích: cập nhật hồ sơ khám (ghi record_revisions nếu đã confirmed)
router.patch(
    '/medical-records/:id',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    updateMedicalRecord
);
// PATCH /api/exams/:id | Quyền: doctor, admin | Mục đích: alias cập nhật hồ sơ khám
router.patch(
    '/exams/:id',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    updateMedicalRecord
);
// POST /api/medical-records/:id/confirm | Quyền: doctor, admin | Mục đích: xác nhận hoàn tất hồ sơ khám (draft -> confirmed)
router.post(
    '/medical-records/:id/confirm',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    confirmMedicalRecord
);
// POST /api/exams/:id/confirm | Quyền: doctor, admin | Mục đích: alias xác nhận hoàn tất hồ sơ khám
router.post(
    '/exams/:id/confirm',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    confirmMedicalRecord
);

// 4. Chẩn đoán ICD-10 (record_diagnoses)
// POST /api/medical-records/:id/diagnoses | Quyền: doctor, admin | Mục đích: thêm chẩn đoán ICD-10 vào hồ sơ khám
router.post(
    '/medical-records/:id/diagnoses',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    addDiagnosisToRecord
);
// DELETE /api/record-diagnoses/:id | Quyền: doctor, admin | Mục đích: xóa chẩn đoán khỏi hồ sơ đang ở trạng thái nháp
router.delete(
    '/record-diagnoses/:id',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    deleteDiagnosis
);

// 5. Chỉ định & kết quả cận lâm sàng (lab_orders)
// GET /api/medical-records/:id/lab-orders | Quyền: patient, doctor, receptionist, admin | Mục đích: xem danh sách chỉ định cận lâm sàng của hồ sơ
router.get(
    '/medical-records/:id/lab-orders',
    authenToken,
    authorizeRoles('patient', 'doctor', 'receptionist', 'admin'),
    listLabOrdersForRecord
);
// POST /api/medical-records/:id/lab-orders | Quyền: doctor, admin | Mục đích: bác sĩ tạo chỉ định dịch vụ cận lâm sàng mới
router.post(
    '/medical-records/:id/lab-orders',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    createLabOrder
);
// PATCH /api/lab-orders/:id/result | Quyền: doctor, receptionist, admin | Mục đích: cập nhật kết quả hoặc hủy chỉ định cận lâm sàng
router.patch(
    '/lab-orders/:id/result',
    authenToken,
    authorizeRoles('doctor', 'receptionist', 'admin'),
    updateLabOrderResult
);

export default router;
