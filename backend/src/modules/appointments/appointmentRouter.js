import express from 'express';
import {
    authenToken,
    optionalAuthenToken,
    authorizeRoles
} from '../../middlewares/authMiddleware.js';
import {
    getSlots,
    createAppointment,
    listAppointments,
    getAppointmentById,
    rescheduleAppointmentByStaff,
    updateAppointmentStatus,
    cancelAppointment,
    createWaitlistEntry,
    listWaitlistEntries,
    updateWaitlistStatus,
    createQueueTicket,
    listTodayQueues,
    listPublicQueueDisplay,
    getQueueTicketById,
    updateQueueTicketStatus,
    updateQueueTicketNumber
} from './appointmentController.js';

const router = express.Router();

// =====================================================================
// 1. TÍNH SLOT TRỐNG & ĐẶT LỊCH (Đặt route tĩnh /available-slots TRƯỚC /:id)
// =====================================================================
// GET /api/slots (Public): Lấy danh sách khung giờ khám còn trống theo ngày, bác sĩ hoặc chuyên khoa
router.get('/slots', getSlots);
// GET /api/appointments/available-slots (Public): Alias của /slots phục vụ giao diện đặt lịch
router.get('/appointments/available-slots', getSlots);
// POST /api/appointments (Public/Optional Auth): Đặt lịch khám cho khách vãng lai, bệnh nhân hoặc lễ tân đặt hộ
router.post('/appointments', optionalAuthenToken, createAppointment);

// =====================================================================
// 2. TRA CỨU & ĐIỀU PHỐI LỊCH HẸN (Phân quyền theo role trong middleware & service)
// =====================================================================
// GET /api/appointments (Auth): Tra cứu danh sách lịch hẹn theo vai trò và bộ lọc
router.get('/appointments', authenToken, listAppointments);
// GET /api/appointments/:id (Auth): Xem chi tiết 1 lịch hẹn kèm lịch sử thay đổi trạng thái
router.get('/appointments/:id', authenToken, getAppointmentById);
// PATCH /api/appointments/:id (Receptionist, Admin): Điều chỉnh giờ khám, bác sĩ hoặc lý do khám của lịch hẹn
router.patch(
    '/appointments/:id',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    rescheduleAppointmentByStaff
);
// PATCH /api/appointments/:id/status (Receptionist, Doctor, Admin): Cập nhật trạng thái lịch hẹn theo state machine
router.patch(
    '/appointments/:id/status',
    authenToken,
    authorizeRoles('receptionist', 'doctor', 'admin'),
    updateAppointmentStatus
);
// POST /api/appointments/:id/cancel (Auth): Hủy lịch hẹn kèm lý do (kiểm tra chính sách minCancelHours với bệnh nhân)
router.post('/appointments/:id/cancel', authenToken, cancelAppointment);

// =====================================================================
// 3. DANH SÁCH CHỜ KHI KÍN LỊCH (waitlist_entries)
// =====================================================================
// GET /api/waitlist (Patient, Receptionist, Doctor, Admin): Xem danh sách chờ khám khi bác sĩ kín lịch
router.get(
    '/waitlist',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    listWaitlistEntries
);
// POST /api/waitlist (Patient, Receptionist, Admin): Đăng ký bệnh nhân vào danh sách chờ khám
router.post(
    '/waitlist',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'admin'),
    createWaitlistEntry
);
// PATCH /api/waitlist/:id/status (Receptionist, Admin): Cập nhật trạng thái xử lý danh sách chờ (offered/booked/expired)
router.patch(
    '/waitlist/:id/status',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    updateWaitlistStatus
);

// =====================================================================
// 4. HÀNG CHỜ KHÁM TRONG NGÀY (Đặt /today và /display TRƯỚC /:id)
// =====================================================================
// GET /api/queues/display (Public): Lấy dữ liệu hiển thị màn hình TV hàng chờ tại sảnh phòng khám
router.get('/queues/display', listPublicQueueDisplay);
// GET /api/queues/today (Patient, Receptionist, Doctor, Admin): Xem bảng hàng chờ khám trong ngày theo vai trò
router.get(
    '/queues/today',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    listTodayQueues
);
// GET /api/doctor/queue (Doctor, Admin): Alias lấy hàng chờ khám trong ngày dành cho màn hình bác sĩ
router.get(
    '/doctor/queue',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    listTodayQueues
);
// POST /api/queues (Receptionist, Admin): Check-in cấp số thứ tự hàng chờ từ lịch hẹn hoặc khách walk-in
router.post(
    '/queues',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    createQueueTicket
);
// GET /api/queues/:id (Patient, Receptionist, Doctor, Admin): Xem chi tiết 1 phiếu hàng chờ kèm lịch sử trạng thái
router.get(
    '/queues/:id',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    getQueueTicketById
);
// PATCH /api/queues/:id/status (Receptionist, Doctor, Admin): Gọi số, bắt đầu khám, hoàn tất, bỏ qua hoặc hủy phiếu
router.patch(
    '/queues/:id/status',
    authenToken,
    authorizeRoles('receptionist', 'doctor', 'admin'),
    updateQueueTicketStatus
);
// PATCH /api/queues/:id/number (Receptionist, Admin): Điều chỉnh số thứ tự hoặc mức ưu tiên của phiếu hàng chờ
router.patch(
    '/queues/:id/number',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    updateQueueTicketNumber
);

export default router;
