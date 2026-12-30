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
    syncDoctorSchedules,
    listDoctorExceptions,
    createDoctorException,
    deleteDoctorException,
    listAffectedAppointments,
    notifyRescheduleAppointments
} from './doctorController.js';

const router = express.Router();

// =====================================================================
// NHÓM ROUTE PUBLIC & TRA CỨU THÔNG TIN BÁC SĨ
// =====================================================================
// GET /api/doctors - Lấy danh sách bác sĩ (Public, hỗ trợ lọc chuyên khoa/từ khóa)
router.get('/', listDoctors);
// GET /api/doctors/:id/schedules - Xem lịch làm việc theo thứ trong tuần của bác sĩ (Public)
router.get('/:id/schedules', listDoctorSchedules);
// GET /api/doctors/:id/exceptions - Xem danh sách ngày nghỉ / ngoại lệ của bác sĩ (Public)
router.get('/:id/exceptions', listDoctorExceptions);
// GET /api/doctors/:id/affected-appointments - Kiểm tra lịch hẹn tương lai bị ảnh hưởng khi đổi lịch (Quyền: admin)
router.get(
    '/:id/affected-appointments',
    authenToken,
    authorizeRoles('admin'),
    listAffectedAppointments
);
// GET /api/doctors/:id - Xem chi tiết hồ sơ bác sĩ kèm lịch làm việc (Public; đặt sau các sub-route tĩnh)
router.get('/:id', getDoctorById);

// =====================================================================
// NHÓM ROUTE QUẢN LÝ HỒ SƠ, LỊCH LÀM VIỆC & NGÀY NGHỈ BÁC SĨ (Quyền: admin)
// =====================================================================
// POST /api/doctors - Tạo hồ sơ bác sĩ gắn với tài khoản user (Quyền: admin)
router.post('/', authenToken, authorizeRoles('admin'), createDoctor);
// PATCH /api/doctors/:id - Cập nhật thông tin hồ sơ bác sĩ (Quyền: admin)
router.patch('/:id', authenToken, authorizeRoles('admin'), updateDoctor);

// PUT /api/doctors/:id/schedules - Đồng bộ toàn bộ lịch làm việc tuần của bác sĩ (Quyền: admin)
router.put('/:id/schedules', authenToken, authorizeRoles('admin'), syncDoctorSchedules);
// POST /api/doctors/:id/schedules - Thêm một ca làm việc theo thứ cho bác sĩ (Quyền: admin)
router.post('/:id/schedules', authenToken, authorizeRoles('admin'), createDoctorSchedule);
// PATCH /api/doctors/:id/schedules/:scheduleId - Cập nhật một ca làm việc (Quyền: admin)
router.patch(
    '/:id/schedules/:scheduleId',
    authenToken,
    authorizeRoles('admin'),
    updateDoctorSchedule
);
// DELETE /api/doctors/:id/schedules/:scheduleId - Xóa một ca làm việc (Quyền: admin)
router.delete(
    '/:id/schedules/:scheduleId',
    authenToken,
    authorizeRoles('admin'),
    deleteDoctorSchedule
);

// POST /api/doctors/:id/exceptions - Thêm ngày nghỉ / khung giờ nghỉ ngoại lệ (Quyền: admin)
router.post('/:id/exceptions', authenToken, authorizeRoles('admin'), createDoctorException);
// DELETE /api/doctors/:id/exceptions/:exceptionId - Xóa ngày nghỉ ngoại lệ (Quyền: admin)
router.delete(
    '/:id/exceptions/:exceptionId',
    authenToken,
    authorizeRoles('admin'),
    deleteDoctorException
);

// POST /api/doctors/:id/notify-reschedule - Gửi thông báo yêu cầu đổi giờ cho bệnh nhân bị ảnh hưởng (Quyền: admin)
router.post(
    '/:id/notify-reschedule',
    authenToken,
    authorizeRoles('admin'),
    notifyRescheduleAppointments
);

export default router;
