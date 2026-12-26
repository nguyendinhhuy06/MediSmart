import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listDoctors,
    getDoctorById,
    createDoctor,
    updateDoctor,
    listDoctorSchedules,
    createDoctorSchedule,
    updateDoctorSchedule,
    deleteDoctorSchedule,
    listDoctorExceptions,
    createDoctorException,
    deleteDoctorException
} from './doctorController.js';

const router = express.Router();

// Public: danh sách, chi tiết, lịch làm việc và ngày nghỉ của bác sĩ
router.get('/', listDoctors);
router.get('/:id/schedules', listDoctorSchedules);
router.get('/:id/exceptions', listDoctorExceptions);
router.get('/:id', getDoctorById);

// Chỉ Admin: quản lý hồ sơ bác sĩ, ca làm việc theo tuần và ngày nghỉ/ngoại lệ
router.post('/', authenToken, authorizeRoles('admin'), createDoctor);
router.patch('/:id', authenToken, authorizeRoles('admin'), updateDoctor);

router.post('/:id/schedules', authenToken, authorizeRoles('admin'), createDoctorSchedule);
router.patch(
    '/:id/schedules/:scheduleId',
    authenToken,
    authorizeRoles('admin'),
    updateDoctorSchedule
);
router.delete(
    '/:id/schedules/:scheduleId',
    authenToken,
    authorizeRoles('admin'),
    deleteDoctorSchedule
);

router.post('/:id/exceptions', authenToken, authorizeRoles('admin'), createDoctorException);
router.delete(
    '/:id/exceptions/:exceptionId',
    authenToken,
    authorizeRoles('admin'),
    deleteDoctorException
);

export default router;
