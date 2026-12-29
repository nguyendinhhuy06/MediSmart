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

router.get('/me/overview', ...patientOnly, getMyOverview);
router.get('/me', ...patientOnly, getMyProfile);
router.patch('/me', ...patientOnly, updateMyProfile);

router.post('/me/allergies', ...patientOnly, createMyAllergy);
router.patch('/me/allergies/:id', ...patientOnly, updateMyAllergy);
router.delete('/me/allergies/:id', ...patientOnly, deleteMyAllergy);

router.post('/me/conditions', ...patientOnly, createMyCondition);
router.delete('/me/conditions/:id', ...patientOnly, deleteMyCondition);

router.get('/me/relations', ...patientOnly, getMyRelations);
router.post('/me/relations', ...patientOnly, createMyRelation);
router.delete('/me/relations/:id', ...patientOnly, deleteMyRelation);

router.get('/me/insurance-cards', ...patientOnly, listMyInsuranceCards);
router.post('/me/insurance-cards', ...patientOnly, createMyInsuranceCard);

router.get('/me/appointments', ...patientOnly, getMyAppointments);
router.post('/me/appointments', ...patientOnly, createMyAppointment);
router.patch('/me/appointments/:id', ...patientOnly, rescheduleMyAppointment);
router.post('/me/appointments/:id/cancel', ...patientOnly, cancelMyAppointment);

router.get('/me/records', ...patientOnly, getMyMedicalRecords);
router.get('/me/records/:id', ...patientOnly, getMyMedicalRecordDetail);

// =====================================================================
// 2. QUẢN LÝ HỒ SƠ BỆNH NHÂN CHO NHÂN VIÊN (Lễ tân / Bác sĩ / Admin)
// =====================================================================
const clinicalAndDeskRoles = [authenToken, authorizeRoles('receptionist', 'doctor', 'admin')];
const deskAndAdminRoles = [authenToken, authorizeRoles('receptionist', 'admin')];

// Đặt /duplicates trước /:id để không bị bắt nhầm param
router.get('/duplicates', ...clinicalAndDeskRoles, checkPatientDuplicates);
router.get('/', ...clinicalAndDeskRoles, listPatientsForStaff);
router.post('/', ...deskAndAdminRoles, createPatientForStaff);

router.get('/:id', ...clinicalAndDeskRoles, getPatientDetailForStaff);
router.patch('/:id', ...deskAndAdminRoles, updatePatientForStaff);
router.post('/:id/account', ...deskAndAdminRoles, provisionPatientAccountForStaff);

router.get('/:id/allergies', ...clinicalAndDeskRoles, listPatientAllergiesForStaff);
router.post('/:id/allergies', ...clinicalAndDeskRoles, createPatientAllergyForStaff);
router.patch('/:id/allergies/:allergyId', ...clinicalAndDeskRoles, updatePatientAllergyForStaff);
router.delete('/:id/allergies/:allergyId', ...clinicalAndDeskRoles, deletePatientAllergyForStaff);

router.get('/:id/conditions', ...clinicalAndDeskRoles, listPatientConditionsForStaff);
router.post('/:id/conditions', ...clinicalAndDeskRoles, createPatientConditionForStaff);
router.delete('/:id/conditions/:conditionId', ...clinicalAndDeskRoles, deletePatientConditionForStaff);

router.get('/:id/insurance-cards', ...clinicalAndDeskRoles, listPatientInsuranceCardsForStaff);
router.post('/:id/insurance-cards', ...deskAndAdminRoles, createPatientInsuranceCardForStaff);
router.patch('/:id/insurance-cards/:cardId/verify', ...deskAndAdminRoles, verifyPatientInsuranceCard);

export default router;
