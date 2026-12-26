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
router.get('/slots', getSlots);
router.get('/appointments/available-slots', getSlots);
router.post('/appointments', optionalAuthenToken, createAppointment);

// =====================================================================
// 2. TRA CỨU & ĐIỀU PHỐI LỊCH HẸN (Phân quyền theo role trong middleware & service)
// =====================================================================
router.get('/appointments', authenToken, listAppointments);
router.get('/appointments/:id', authenToken, getAppointmentById);
router.patch(
    '/appointments/:id',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    rescheduleAppointmentByStaff
);
router.patch(
    '/appointments/:id/status',
    authenToken,
    authorizeRoles('receptionist', 'doctor', 'admin'),
    updateAppointmentStatus
);
router.post('/appointments/:id/cancel', authenToken, cancelAppointment);

// =====================================================================
// 3. DANH SÁCH CHỜ KHI KÍN LỊCH (waitlist_entries)
// =====================================================================
router.get(
    '/waitlist',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    listWaitlistEntries
);
router.post(
    '/waitlist',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'admin'),
    createWaitlistEntry
);
router.patch(
    '/waitlist/:id/status',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    updateWaitlistStatus
);

// =====================================================================
// 4. HÀNG CHỜ KHÁM TRONG NGÀY (Đặt /today và /display TRƯỚC /:id)
// =====================================================================
router.get('/queues/display', listPublicQueueDisplay);
router.get(
    '/queues/today',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    listTodayQueues
);
router.get(
    '/doctor/queue',
    authenToken,
    authorizeRoles('doctor', 'admin'),
    listTodayQueues
);
router.post(
    '/queues',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    createQueueTicket
);
router.get(
    '/queues/:id',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    getQueueTicketById
);
router.patch(
    '/queues/:id/status',
    authenToken,
    authorizeRoles('receptionist', 'doctor', 'admin'),
    updateQueueTicketStatus
);
router.patch(
    '/queues/:id/number',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    updateQueueTicketNumber
);

export default router;
