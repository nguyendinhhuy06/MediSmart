import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    getMyOverview,
    getMyProfile,
    updateMyProfile,
    createMyAllergy,
    updateMyAllergy,
    deleteMyAllergy,
    createMyCondition,
    deleteMyCondition,
    getMyRelations,
    createMyRelation,
    deleteMyRelation,
    getMyAppointments,
    createMyAppointment,
    cancelMyAppointment,
    rescheduleMyAppointment,
    getMyMedicalRecords,
    getMyMedicalRecordDetail,
    listPatientsForStaff,
    checkPatientDuplicates,
    getPatientDetailForStaff,
    createPatientForStaff,
    updatePatientForStaff,
    listPatientAllergiesForStaff,
    createPatientAllergyForStaff,
    updatePatientAllergyForStaff,
    deletePatientAllergyForStaff,
    listPatientConditionsForStaff,
    createPatientConditionForStaff,
    deletePatientConditionForStaff,
    provisionPatientAccountForStaff,
    listMyInsuranceCards,
    createMyInsuranceCard,
    listPatientInsuranceCardsForStaff,
    createPatientInsuranceCardForStaff,
    verifyPatientInsuranceCard
} from './patientController.js';

const router = express.Router();

// =====================================================================
// 1. CỔNG BỆNH NHÂN (/me/* — phải khai báo TRƯỚC các route tham số /:id)
// =====================================================================
const patientOnly = [authenToken, authorizeRoles('patient')];

// Tổng quan & hồ sơ cá nhân bệnh nhân (Quyền: patient)
router.get('/me/overview', ...patientOnly, getMyOverview); // GET /api/patients/me/overview: dashboard tổng quan
router.get('/me', ...patientOnly, getMyProfile); // GET /api/patients/me: xem hồ sơ cá nhân
router.patch('/me', ...patientOnly, updateMyProfile); // PATCH /api/patients/me: cập nhật hồ sơ cá nhân

// Dị ứng cá nhân (Quyền: patient)
router.post('/me/allergies', ...patientOnly, createMyAllergy); // POST /api/patients/me/allergies: khai báo dị ứng
router.patch('/me/allergies/:id', ...patientOnly, updateMyAllergy); // PATCH /api/patients/me/allergies/:id: sửa dị ứng tự khai báo
router.delete('/me/allergies/:id', ...patientOnly, deleteMyAllergy); // DELETE /api/patients/me/allergies/:id: xóa dị ứng tự khai báo

// Bệnh nền cá nhân (Quyền: patient)
router.post('/me/conditions', ...patientOnly, createMyCondition); // POST /api/patients/me/conditions: khai báo bệnh nền
router.delete('/me/conditions/:id', ...patientOnly, deleteMyCondition); // DELETE /api/patients/me/conditions/:id: xóa bệnh nền tự khai báo

// Hồ sơ người thân (Quyền: patient)
router.get('/me/relations', ...patientOnly, getMyRelations); // GET /api/patients/me/relations: danh sách người thân
router.post('/me/relations', ...patientOnly, createMyRelation); // POST /api/patients/me/relations: thêm hồ sơ người thân
router.delete('/me/relations/:id', ...patientOnly, deleteMyRelation); // DELETE /api/patients/me/relations/:id: gỡ liên kết người thân

// Thẻ BHYT cá nhân (Quyền: patient)
router.get('/me/insurance-cards', ...patientOnly, listMyInsuranceCards); // GET /api/patients/me/insurance-cards: danh sách thẻ BHYT
router.post('/me/insurance-cards', ...patientOnly, createMyInsuranceCard); // POST /api/patients/me/insurance-cards: khai báo thẻ BHYT mới

// Lịch hẹn của bản thân & người thân (Quyền: patient)
router.get('/me/appointments', ...patientOnly, getMyAppointments); // GET /api/patients/me/appointments: danh sách lịch hẹn
router.post('/me/appointments', ...patientOnly, createMyAppointment); // POST /api/patients/me/appointments: đặt lịch hẹn trực tuyến
router.patch('/me/appointments/:id', ...patientOnly, rescheduleMyAppointment); // PATCH /api/patients/me/appointments/:id: đổi lịch hẹn
router.post('/me/appointments/:id/cancel', ...patientOnly, cancelMyAppointment); // POST /api/patients/me/appointments/:id/cancel: hủy lịch hẹn

// Lịch sử hồ sơ khám bệnh đã xác nhận (Quyền: patient)
router.get('/me/records', ...patientOnly, getMyMedicalRecords); // GET /api/patients/me/records: danh sách lần khám đã xác nhận
router.get('/me/records/:id', ...patientOnly, getMyMedicalRecordDetail); // GET /api/patients/me/records/:id: chi tiết 1 lần khám

// =====================================================================
// 2. QUẢN LÝ HỒ SƠ BỆNH NHÂN CHO NHÂN VIÊN (Lễ tân / Bác sĩ / Admin)
// =====================================================================
const clinicalAndDeskRoles = [authenToken, authorizeRoles('receptionist', 'doctor', 'admin')];
const deskAndAdminRoles = [authenToken, authorizeRoles('receptionist', 'admin')];

// Đặt /duplicates trước /:id để không bị bắt nhầm param
router.get('/duplicates', ...clinicalAndDeskRoles, checkPatientDuplicates); // GET /api/patients/duplicates (receptionist/doctor/admin): kiểm tra trùng hồ sơ
router.get('/', ...clinicalAndDeskRoles, listPatientsForStaff); // GET /api/patients (receptionist/doctor/admin): tìm kiếm bệnh nhân
router.post('/', ...deskAndAdminRoles, createPatientForStaff); // POST /api/patients (receptionist/admin): tạo hồ sơ bệnh nhân tại quầy

router.get('/:id', ...clinicalAndDeskRoles, getPatientDetailForStaff); // GET /api/patients/:id (receptionist/doctor/admin): chi tiết hồ sơ bệnh nhân
router.patch('/:id', ...deskAndAdminRoles, updatePatientForStaff); // PATCH /api/patients/:id (receptionist/admin): cập nhật hồ sơ bệnh nhân
router.post('/:id/account', ...deskAndAdminRoles, provisionPatientAccountForStaff); // POST /api/patients/:id/account (receptionist/admin): cấp hoặc liên kết tài khoản

// Quản lý dị ứng bệnh nhân cho nhân viên
router.get('/:id/allergies', ...clinicalAndDeskRoles, listPatientAllergiesForStaff); // GET /api/patients/:id/allergies (receptionist/doctor/admin)
router.post('/:id/allergies', ...clinicalAndDeskRoles, createPatientAllergyForStaff); // POST /api/patients/:id/allergies (receptionist/doctor/admin)
router.patch('/:id/allergies/:allergyId', ...clinicalAndDeskRoles, updatePatientAllergyForStaff); // PATCH /api/patients/:id/allergies/:allergyId (receptionist/doctor/admin)
router.delete('/:id/allergies/:allergyId', ...clinicalAndDeskRoles, deletePatientAllergyForStaff); // DELETE /api/patients/:id/allergies/:allergyId (receptionist/doctor/admin)

// Quản lý bệnh nền bệnh nhân cho nhân viên
router.get('/:id/conditions', ...clinicalAndDeskRoles, listPatientConditionsForStaff); // GET /api/patients/:id/conditions (receptionist/doctor/admin)
router.post('/:id/conditions', ...clinicalAndDeskRoles, createPatientConditionForStaff); // POST /api/patients/:id/conditions (receptionist/doctor/admin)
router.delete('/:id/conditions/:conditionId', ...clinicalAndDeskRoles, deletePatientConditionForStaff); // DELETE /api/patients/:id/conditions/:conditionId (receptionist/doctor/admin)

// Quản lý và xác minh thẻ BHYT của bệnh nhân
router.get('/:id/insurance-cards', ...clinicalAndDeskRoles, listPatientInsuranceCardsForStaff); // GET /api/patients/:id/insurance-cards (receptionist/doctor/admin)
router.post('/:id/insurance-cards', ...deskAndAdminRoles, createPatientInsuranceCardForStaff); // POST /api/patients/:id/insurance-cards (receptionist/admin)
router.patch('/:id/insurance-cards/:cardId/verify', ...deskAndAdminRoles, verifyPatientInsuranceCard); // PATCH /api/patients/:id/insurance-cards/:cardId/verify (receptionist/admin)

export default router;
